import { Hono } from 'hono';
import type { Env, ConfirmAnswersRequest, ManualScoresRequest, GradeResponse, SubmissionResults } from '../types';
import { errorResponse, notFound, badRequest } from '../lib/errors';
import { getAIProvider } from '../lib/ai-provider';

const grading = new Hono<{ Bindings: Env }>();

// PUT /api/v1/submissions/:id/answers — Confirm or correct extracted answers
grading.put('/submissions/:id/answers', async (c) => {
  const db = c.env.DB;
  const subId = c.req.param('id');

  const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
  if (!sub) return notFound(c, 'Submission');

  if (sub.status !== 'review' && sub.status !== 'manual_entry') {
    return errorResponse(c, 422, 'Submission must be in review or manual_entry status to confirm answers');
  }

  const body = await c.req.json<ConfirmAnswersRequest>().catch(() => null);
  if (!body || !Array.isArray(body.mc_answers) || !Array.isArray(body.open_answers)) {
    return badRequest(c, 'Request body must include mc_answers and open_answers arrays');
  }

  // Delete existing answers and re-insert
  const stmts: D1PreparedStatement[] = [
    db.prepare('DELETE FROM mc_answers WHERE submission_id = ?').bind(subId),
    db.prepare('DELETE FROM open_answers WHERE submission_id = ?').bind(subId),
  ];

  const mcStmt = db.prepare(
    'INSERT INTO mc_answers (id, submission_id, question_number, student_answer) VALUES (?, ?, ?, ?)'
  );
  for (const mc of body.mc_answers) {
    stmts.push(
      mcStmt.bind(crypto.randomUUID().replace(/-/g, ''), subId, mc.question_number, mc.answer)
    );
  }

  const openStmt = db.prepare(
    'INSERT INTO open_answers (id, submission_id, question_number, extracted_answer) VALUES (?, ?, ?, ?)'
  );
  for (const oa of body.open_answers) {
    stmts.push(
      openStmt.bind(crypto.randomUUID().replace(/-/g, ''), subId, oa.question_number, oa.answer)
    );
  }

  stmts.push(
    db.prepare('UPDATE submissions SET status = ? WHERE id = ?').bind('confirmed', subId)
  );

  await db.batch(stmts);

  // Return updated submission
  const updated = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
  const mcRows = await db
    .prepare('SELECT question_number, student_answer as answer FROM mc_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(subId).all();
  const openRows = await db
    .prepare('SELECT question_number, extracted_answer as answer FROM open_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(subId).all();

  return c.json({
    submission_id: updated.id,
    exam_id: updated.exam_id,
    student_name: updated.student_name,
    external_student_id: updated.external_student_id,
    external_exam_id: updated.external_exam_id,
    status: updated.status,
    extracted_answers: {
      mc_answers: mcRows.results,
      open_answers: openRows.results,
    },
  });
});

// POST /api/v1/submissions/:id/grade — Trigger grading
grading.post('/submissions/:id/grade', async (c) => {
  const db = c.env.DB;
  const subId = c.req.param('id');

  const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
  if (!sub) return notFound(c, 'Submission');

  if (sub.status !== 'confirmed') {
    return errorResponse(c, 422, 'Submission must be in confirmed status to grade');
  }

  const result = await gradeSubmission(db, c.env, sub);
  return c.json(result);
});

// GET /api/v1/submissions/:id/results — Full grading results
grading.get('/submissions/:id/results', async (c) => {
  const db = c.env.DB;
  const subId = c.req.param('id');

  const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
  if (!sub) return notFound(c, 'Submission');

  const mcRows = await db
    .prepare('SELECT question_number, student_answer, correct_answer, is_correct FROM mc_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(subId).all();
  const openRows = await db
    .prepare('SELECT question_number, extracted_answer, ai_score, ai_feedback FROM open_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(subId).all();

  const results: SubmissionResults = {
    submission_id: sub.id,
    exam_id: sub.exam_id,
    student_name: sub.student_name,
    external_student_id: sub.external_student_id,
    external_exam_id: sub.external_exam_id,
    status: sub.status,
    mc_score: sub.mc_score,
    mc_total: sub.mc_total,
    open_score: sub.open_score,
    open_total: sub.open_total,
    total_score: sub.total_score,
    mc_answers: mcRows.results as SubmissionResults['mc_answers'],
    open_answers: openRows.results as SubmissionResults['open_answers'],
  };

  return c.json(results);
});

// PUT /api/v1/submissions/:id/open-scores — Manually score open-ended questions
grading.put('/submissions/:id/open-scores', async (c) => {
  const db = c.env.DB;
  const subId = c.req.param('id');

  const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
  if (!sub) return notFound(c, 'Submission');

  const body = await c.req.json<ManualScoresRequest>().catch(() => null);
  if (!body || !Array.isArray(body.scores)) {
    return badRequest(c, 'Request body must include scores array');
  }

  // Update each open answer's score and feedback
  const stmts: D1PreparedStatement[] = [];
  for (const s of body.scores) {
    stmts.push(
      db.prepare('UPDATE open_answers SET ai_score = ?, ai_feedback = ? WHERE submission_id = ? AND question_number = ?')
        .bind(s.score, s.feedback ?? null, subId, s.question_number)
    );
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }

  // Recompute open_score and total_score
  const openRows = await db
    .prepare('SELECT ai_score FROM open_answers WHERE submission_id = ?')
    .bind(subId).all();

  const openQuestions = await db
    .prepare('SELECT max_score FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(sub.exam_id).all();

  const openTotal = openQuestions.results.reduce((sum: number, q: any) => sum + (q.max_score || 10), 0);
  const scoredAnswers = openRows.results.filter((r: any) => r.ai_score !== null);
  const openScore = scoredAnswers.reduce((sum: number, r: any) => sum + r.ai_score, 0);

  let totalScore: number | null = null;
  const mcTotal = sub.mc_total ?? 0;
  const mcScore = sub.mc_score ?? 0;
  const grandTotal = mcTotal + openTotal;

  if (grandTotal > 0 && scoredAnswers.length === openRows.results.length) {
    totalScore = Math.round(((mcScore + openScore) / grandTotal) * 10000) / 100;
  }

  await db
    .prepare('UPDATE submissions SET open_score = ?, open_total = ?, total_score = ? WHERE id = ?')
    .bind(openScore, openTotal, totalScore, subId).run();

  const updated = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first();
  return c.json(updated);
});

// POST /api/v1/exams/:id/submissions/batch/grade — Batch grade all confirmed submissions
grading.post('/:id/submissions/batch/grade', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const exam = await db.prepare('SELECT id FROM exams WHERE id = ?').bind(examId).first();
  if (!exam) return notFound(c, 'Exam');

  const rows = await db
    .prepare("SELECT * FROM submissions WHERE exam_id = ? AND status = 'confirmed'")
    .bind(examId).all();

  if (rows.results.length === 0) {
    return c.json({ message: 'No confirmed submissions to grade', results: [] });
  }

  const results: GradeResponse[] = [];
  for (const sub of rows.results) {
    const result = await gradeSubmission(db, c.env, sub as any);
    results.push(result);
  }

  return c.json({ graded: results.length, results });
});

// --- Core grading logic ---

export async function gradeSubmission(db: D1Database, env: Env, sub: any): Promise<GradeResponse> {
  const aiProvider = getAIProvider(env);

  // Load MC questions (answer key)
  const mcQuestions = await db
    .prepare('SELECT question_number, correct_answer FROM mc_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(sub.exam_id).all();
  const mcKeyMap = new Map<number, string>();
  for (const q of mcQuestions.results as any[]) {
    mcKeyMap.set(q.question_number, q.correct_answer);
  }

  // Load student MC answers
  const mcAnswers = await db
    .prepare('SELECT id, question_number, student_answer FROM mc_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(sub.id).all();

  // Grade MC
  let mcScore = 0;
  const mcTotal = mcQuestions.results.length;
  const mcUpdateStmts: D1PreparedStatement[] = [];

  for (const row of mcAnswers.results as any[]) {
    const correctAnswer = mcKeyMap.get(row.question_number) ?? null;
    const isCorrect = correctAnswer !== null && row.student_answer !== null
      ? (row.student_answer.toUpperCase() === correctAnswer.toUpperCase() ? 1 : 0)
      : 0;
    if (isCorrect) mcScore++;

    mcUpdateStmts.push(
      db.prepare('UPDATE mc_answers SET correct_answer = ?, is_correct = ? WHERE id = ?')
        .bind(correctAnswer, isCorrect, row.id)
    );
  }

  // Load open questions and student answers
  const openQuestions = await db
    .prepare('SELECT question_number, question_text, model_answer, max_score FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(sub.exam_id).all();
  const openAnswers = await db
    .prepare('SELECT id, question_number, extracted_answer FROM open_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(sub.id).all();

  const openTotal = (openQuestions.results as any[]).reduce((sum, q) => sum + (q.max_score || 10), 0);
  let openScore: number | null = null;
  const openUpdateStmts: D1PreparedStatement[] = [];

  if (aiProvider) {
    // AI grading mode
    openScore = 0;
    const openQMap = new Map<number, any>();
    for (const q of openQuestions.results as any[]) {
      openQMap.set(q.question_number, q);
    }

    for (const row of openAnswers.results as any[]) {
      const question = openQMap.get(row.question_number);
      if (!question || !row.extracted_answer) {
        openUpdateStmts.push(
          db.prepare('UPDATE open_answers SET ai_score = ?, ai_feedback = ? WHERE id = ?')
            .bind(0, 'No answer provided', row.id)
        );
        continue;
      }

      const gradeResult = await aiProvider.gradeOpenEndedAnswer(
        row.extracted_answer,
        question.model_answer,
        question.question_text
      );

      // Clamp score to max_score
      const maxScore = question.max_score || 10;
      const clampedScore = Math.min(Math.max(0, gradeResult.score), maxScore);
      openScore += clampedScore;

      openUpdateStmts.push(
        db.prepare('UPDATE open_answers SET ai_score = ?, ai_feedback = ? WHERE id = ?')
          .bind(clampedScore, gradeResult.feedback, row.id)
      );
    }
  } else {
    // Manual mode: set null scores
    for (const row of openAnswers.results as any[]) {
      openUpdateStmts.push(
        db.prepare('UPDATE open_answers SET ai_score = ?, ai_feedback = ? WHERE id = ?')
          .bind(null, null, row.id)
      );
    }
  }

  // Compute total score as percentage
  const grandTotal = mcTotal + openTotal;
  let totalScore: number | null = null;
  if (grandTotal > 0 && openScore !== null) {
    totalScore = Math.round(((mcScore + openScore) / grandTotal) * 10000) / 100;
  }

  // Batch update all answers + submission
  const allStmts = [
    ...mcUpdateStmts,
    ...openUpdateStmts,
    db.prepare('UPDATE submissions SET mc_score = ?, mc_total = ?, open_score = ?, open_total = ?, total_score = ?, status = ? WHERE id = ?')
      .bind(mcScore, mcTotal, openScore, openTotal, totalScore, 'graded', sub.id),
  ];

  await db.batch(allStmts);

  return {
    submission_id: sub.id,
    status: 'graded',
    mc_score: mcScore,
    mc_total: mcTotal,
    open_score: openScore,
    open_total: openTotal,
    total_score: totalScore,
  };
}

export default grading;
