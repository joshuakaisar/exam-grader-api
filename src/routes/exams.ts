import { Hono } from 'hono';
import type { Env, CreateExamRequest } from '../types';
import { errorResponse, notFound, badRequest } from '../lib/errors';

const exams = new Hono<{ Bindings: Env }>();

// POST /api/v1/exams — Create exam with questions
exams.post('/', async (c) => {
  const body = await c.req.json<CreateExamRequest>().catch(() => null);
  if (!body || !body.title) {
    return badRequest(c, 'Missing required field: title');
  }

  const db = c.env.DB;
  const examId = crypto.randomUUID().replace(/-/g, '');

  // Insert exam
  await db
    .prepare('INSERT INTO exams (id, title, external_exam_id) VALUES (?, ?, ?)')
    .bind(examId, body.title, body.external_exam_id ?? null)
    .run();

  // Insert MC questions
  const mcQuestions = body.mc_questions ?? [];
  if (mcQuestions.length > 0) {
    const mcStmt = db.prepare(
      'INSERT INTO mc_questions (id, exam_id, question_number, question_text, option_a, option_b, option_c, option_d, correct_answer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    await db.batch(
      mcQuestions.map((q) =>
        mcStmt.bind(
          crypto.randomUUID().replace(/-/g, ''),
          examId,
          q.question_number,
          q.question_text,
          q.option_a,
          q.option_b,
          q.option_c,
          q.option_d,
          q.correct_answer
        )
      )
    );
  }

  // Insert open questions
  const openQuestions = body.open_questions ?? [];
  if (openQuestions.length > 0) {
    const openStmt = db.prepare(
      'INSERT INTO open_questions (id, exam_id, question_number, question_text, model_answer, max_score) VALUES (?, ?, ?, ?, ?, ?)'
    );
    await db.batch(
      openQuestions.map((q) =>
        openStmt.bind(
          crypto.randomUUID().replace(/-/g, ''),
          examId,
          q.question_number,
          q.question_text,
          q.model_answer,
          q.max_score ?? 10
        )
      )
    );
  }

  // Fetch the created exam with questions
  const exam = await db
    .prepare('SELECT * FROM exams WHERE id = ?')
    .bind(examId)
    .first();
  const mcRows = await db
    .prepare('SELECT * FROM mc_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();
  const openRows = await db
    .prepare('SELECT * FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();

  return c.json(
    {
      ...exam,
      mc_questions: mcRows.results,
      open_questions: openRows.results,
    },
    201
  );
});

// GET /api/v1/exams — List all exams
exams.get('/', async (c) => {
  const db = c.env.DB;
  const externalExamId = c.req.query('external_exam_id');

  let result;
  if (externalExamId) {
    result = await db
      .prepare('SELECT * FROM exams WHERE external_exam_id = ? ORDER BY created_at DESC')
      .bind(externalExamId)
      .all();
  } else {
    result = await db
      .prepare('SELECT * FROM exams ORDER BY created_at DESC')
      .all();
  }

  return c.json({ exams: result.results });
});

// GET /api/v1/exams/:id — Get exam with all questions
exams.get('/:id', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const exam = await db
    .prepare('SELECT * FROM exams WHERE id = ?')
    .bind(examId)
    .first();

  if (!exam) {
    return notFound(c, 'Exam');
  }

  const mcRows = await db
    .prepare('SELECT * FROM mc_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();
  const openRows = await db
    .prepare('SELECT * FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();

  return c.json({
    ...exam,
    mc_questions: mcRows.results,
    open_questions: openRows.results,
  });
});

// PUT /api/v1/exams/:id — Update exam (delete old questions, re-insert)
exams.put('/:id', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const existing = await db
    .prepare('SELECT * FROM exams WHERE id = ?')
    .bind(examId)
    .first();

  if (!existing) {
    return notFound(c, 'Exam');
  }

  const body = await c.req.json<CreateExamRequest>().catch(() => null);
  if (!body || !body.title) {
    return badRequest(c, 'Missing required field: title');
  }

  // Update exam row
  await db
    .prepare('UPDATE exams SET title = ?, external_exam_id = ? WHERE id = ?')
    .bind(body.title, body.external_exam_id ?? existing.external_exam_id, examId)
    .run();

  // Delete old questions and re-insert
  await db.batch([
    db.prepare('DELETE FROM mc_questions WHERE exam_id = ?').bind(examId),
    db.prepare('DELETE FROM open_questions WHERE exam_id = ?').bind(examId),
  ]);

  const mcQuestions = body.mc_questions ?? [];
  if (mcQuestions.length > 0) {
    const mcStmt = db.prepare(
      'INSERT INTO mc_questions (id, exam_id, question_number, question_text, option_a, option_b, option_c, option_d, correct_answer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    await db.batch(
      mcQuestions.map((q) =>
        mcStmt.bind(
          crypto.randomUUID().replace(/-/g, ''),
          examId,
          q.question_number,
          q.question_text,
          q.option_a,
          q.option_b,
          q.option_c,
          q.option_d,
          q.correct_answer
        )
      )
    );
  }

  const openQuestions = body.open_questions ?? [];
  if (openQuestions.length > 0) {
    const openStmt = db.prepare(
      'INSERT INTO open_questions (id, exam_id, question_number, question_text, model_answer, max_score) VALUES (?, ?, ?, ?, ?, ?)'
    );
    await db.batch(
      openQuestions.map((q) =>
        openStmt.bind(
          crypto.randomUUID().replace(/-/g, ''),
          examId,
          q.question_number,
          q.question_text,
          q.model_answer,
          q.max_score ?? 10
        )
      )
    );
  }

  // Fetch updated exam
  const exam = await db
    .prepare('SELECT * FROM exams WHERE id = ?')
    .bind(examId)
    .first();
  const mcRows = await db
    .prepare('SELECT * FROM mc_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();
  const openRows = await db
    .prepare('SELECT * FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();

  return c.json({
    ...exam,
    mc_questions: mcRows.results,
    open_questions: openRows.results,
  });
});

// DELETE /api/v1/exams/:id — Delete exam and cascade
exams.delete('/:id', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const existing = await db
    .prepare('SELECT * FROM exams WHERE id = ?')
    .bind(examId)
    .first();

  if (!existing) {
    return notFound(c, 'Exam');
  }

  // Delete related data then the exam (cascade via FK should handle it, but be explicit)
  await db.batch([
    db.prepare('DELETE FROM mc_answers WHERE submission_id IN (SELECT id FROM submissions WHERE exam_id = ?)').bind(examId),
    db.prepare('DELETE FROM open_answers WHERE submission_id IN (SELECT id FROM submissions WHERE exam_id = ?)').bind(examId),
    db.prepare('DELETE FROM submissions WHERE exam_id = ?').bind(examId),
    db.prepare('DELETE FROM mc_questions WHERE exam_id = ?').bind(examId),
    db.prepare('DELETE FROM open_questions WHERE exam_id = ?').bind(examId),
    db.prepare('DELETE FROM exams WHERE id = ?').bind(examId),
  ]);

  return c.json({ success: true });
});

export default exams;
