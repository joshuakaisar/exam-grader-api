import { Hono } from 'hono';
import type { Env, ExamContext, ExtractedAnswers, SubmissionUploadResponse } from '../types';
import { errorResponse, notFound, badRequest } from '../lib/errors';
import { getAIProvider } from '../lib/ai-provider';

const submissions = new Hono<{ Bindings: Env }>();

// Helper: load exam context for AI extraction
async function loadExamContext(db: D1Database, examId: string): Promise<ExamContext | null> {
  const exam = await db.prepare('SELECT * FROM exams WHERE id = ?').bind(examId).first();
  if (!exam) return null;

  const mcRows = await db
    .prepare('SELECT question_number, question_text FROM mc_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();
  const openRows = await db
    .prepare('SELECT question_number, question_text FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId)
    .all();

  return {
    mc_question_count: mcRows.results.length,
    open_question_count: openRows.results.length,
    mc_questions: mcRows.results as { question_number: number; question_text: string }[],
    open_questions: openRows.results as { question_number: number; question_text: string }[],
  };
}

// Helper: convert File to base64
async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Helper: store extracted answers in D1
async function storeAnswers(
  db: D1Database,
  submissionId: string,
  extracted: ExtractedAnswers
): Promise<void> {
  const stmts: D1PreparedStatement[] = [];

  const mcStmt = db.prepare(
    'INSERT INTO mc_answers (id, submission_id, question_number, student_answer) VALUES (?, ?, ?, ?)'
  );
  for (const mc of extracted.mc_answers) {
    stmts.push(
      mcStmt.bind(
        crypto.randomUUID().replace(/-/g, ''),
        submissionId,
        mc.question_number,
        mc.answer
      )
    );
  }

  const openStmt = db.prepare(
    'INSERT INTO open_answers (id, submission_id, question_number, extracted_answer) VALUES (?, ?, ?, ?)'
  );
  for (const oa of extracted.open_answers) {
    stmts.push(
      openStmt.bind(
        crypto.randomUUID().replace(/-/g, ''),
        submissionId,
        oa.question_number,
        oa.answer
      )
    );
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }
}

// Helper: create empty answer rows for manual mode
async function storeEmptyAnswers(
  db: D1Database,
  submissionId: string,
  examContext: ExamContext
): Promise<void> {
  const stmts: D1PreparedStatement[] = [];

  const mcStmt = db.prepare(
    'INSERT INTO mc_answers (id, submission_id, question_number, student_answer) VALUES (?, ?, ?, ?)'
  );
  for (const q of examContext.mc_questions) {
    stmts.push(
      mcStmt.bind(
        crypto.randomUUID().replace(/-/g, ''),
        submissionId,
        q.question_number,
        null
      )
    );
  }

  const openStmt = db.prepare(
    'INSERT INTO open_answers (id, submission_id, question_number, extracted_answer) VALUES (?, ?, ?, ?)'
  );
  for (const q of examContext.open_questions) {
    stmts.push(
      openStmt.bind(
        crypto.randomUUID().replace(/-/g, ''),
        submissionId,
        q.question_number,
        null
      )
    );
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }
}

// Helper: build submission response
async function buildSubmissionResponse(
  db: D1Database,
  submissionId: string
): Promise<SubmissionUploadResponse | null> {
  const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(submissionId).first() as any;
  if (!sub) return null;

  const mcRows = await db
    .prepare('SELECT question_number, student_answer as answer FROM mc_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(submissionId)
    .all();
  const openRows = await db
    .prepare('SELECT question_number, extracted_answer as answer FROM open_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(submissionId)
    .all();

  return {
    submission_id: sub.id,
    exam_id: sub.exam_id,
    student_name: sub.student_name,
    external_student_id: sub.external_student_id,
    external_exam_id: sub.external_exam_id,
    status: sub.status,
    extracted_answers: {
      mc_answers: mcRows.results as { question_number: number; answer: string }[],
      open_answers: openRows.results as { question_number: number; answer: string }[],
    },
  };
}

// Helper: process a single scan submission
async function processSingleSubmission(
  db: D1Database,
  env: Env,
  examId: string,
  examContext: ExamContext,
  file: File | null,
  studentName: string | null,
  externalStudentId: string | null,
  externalExamId: string | null,
  batchId: string | null
): Promise<SubmissionUploadResponse> {
  const submissionId = crypto.randomUUID().replace(/-/g, '');
  const aiProvider = getAIProvider(env);

  let status: string;
  let extracted: ExtractedAnswers;

  if (aiProvider && file) {
    // AI Mode: extract answers from scan
    const base64 = await fileToBase64(file);
    extracted = await aiProvider.extractAnswersFromScan(base64, examContext);
    status = 'review';
  } else {
    // Manual Mode: empty answers
    extracted = { mc_answers: [], open_answers: [] };
    status = 'manual_entry';
  }

  // Insert submission
  await db
    .prepare(
      'INSERT INTO submissions (id, exam_id, batch_id, student_name, external_student_id, external_exam_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(submissionId, examId, batchId, studentName, externalStudentId, externalExamId, status)
    .run();

  // Store answers
  if (status === 'review') {
    await storeAnswers(db, submissionId, extracted);
  } else {
    await storeEmptyAnswers(db, submissionId, examContext);
  }

  return (await buildSubmissionResponse(db, submissionId))!;
}

// POST /api/v1/exams/:id/submissions — Single scan upload
submissions.post('/:id/submissions', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const examContext = await loadExamContext(db, examId);
  if (!examContext) {
    return notFound(c, 'Exam');
  }

  let file: File | null = null;
  let studentName: string | null = null;
  let externalStudentId: string | null = null;
  let externalExamId: string | null = null;

  try {
    const formData = await c.req.formData();
    file = formData.get('scan') as File | null;
    studentName = formData.get('student_name') as string | null;
    externalStudentId = formData.get('external_student_id') as string | null;
    externalExamId = formData.get('external_exam_id') as string | null;
  } catch {
    return badRequest(c, 'Invalid multipart form data');
  }

  const aiProvider = getAIProvider(c.env);
  if (aiProvider && !file) {
    return badRequest(c, 'scan file is required when AI mode is enabled');
  }

  try {
    const result = await processSingleSubmission(
      db, c.env, examId, examContext,
      file, studentName, externalStudentId, externalExamId, null
    );
    return c.json(result, 201);
  } catch (err: any) {
    console.error('Submission processing error:', err);
    return errorResponse(c, 500, 'Failed to process submission', err.message);
  }
});

// POST /api/v1/exams/:id/submissions/batch — Batch scan upload
submissions.post('/:id/submissions/batch', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const examContext = await loadExamContext(db, examId);
  if (!examContext) {
    return notFound(c, 'Exam');
  }

  let scans: File[] = [];
  let metadata: { filename?: string; student_name?: string; external_student_id?: string }[] = [];
  let externalExamId: string | null = null;

  try {
    const formData = await c.req.formData();
    // Collect all scan files
    for (const [key, value] of formData.entries()) {
      if (key === 'scans' && typeof value !== 'string') {
        scans.push(value);
      }
    }
    const metadataStr = formData.get('metadata') as string | null;
    if (metadataStr) {
      metadata = JSON.parse(metadataStr);
    }
    externalExamId = formData.get('external_exam_id') as string | null;
  } catch {
    return badRequest(c, 'Invalid multipart form data or metadata JSON');
  }

  if (scans.length === 0) {
    return badRequest(c, 'At least one scan file is required');
  }

  const batchId = crypto.randomUUID().replace(/-/g, '');
  const results: SubmissionUploadResponse[] = [];
  let failed = 0;

  // Process sequentially to respect rate limits
  for (let i = 0; i < scans.length; i++) {
    const file = scans[i];
    // Match metadata by filename or index
    const meta = metadata.find((m) => m.filename === file.name) ?? metadata[i] ?? {};

    try {
      const result = await processSingleSubmission(
        db, c.env, examId, examContext,
        file,
        meta.student_name ?? null,
        meta.external_student_id ?? null,
        externalExamId,
        batchId
      );
      results.push(result);
    } catch (err: any) {
      console.error(`Batch scan ${i} error:`, err);
      failed++;
      // Create a failed submission record
      const subId = crypto.randomUUID().replace(/-/g, '');
      await db
        .prepare(
          'INSERT INTO submissions (id, exam_id, batch_id, student_name, external_student_id, external_exam_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .bind(subId, examId, batchId, meta.student_name ?? null, meta.external_student_id ?? null, externalExamId, 'failed')
        .run();
      results.push({
        submission_id: subId,
        exam_id: examId,
        student_name: meta.student_name ?? null,
        external_student_id: meta.external_student_id ?? null,
        external_exam_id: externalExamId,
        status: 'failed',
        extracted_answers: { mc_answers: [], open_answers: [] },
      });
    }
  }

  return c.json({
    batch_id: batchId,
    total: scans.length,
    processed: scans.length - failed,
    failed,
    submissions: results,
  }, 201);
});

// GET /api/v1/exams/:id/submissions — List submissions for exam
submissions.get('/:id/submissions', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const exam = await db.prepare('SELECT id FROM exams WHERE id = ?').bind(examId).first();
  if (!exam) {
    return notFound(c, 'Exam');
  }

  const rows = await db
    .prepare('SELECT * FROM submissions WHERE exam_id = ? ORDER BY created_at DESC')
    .bind(examId)
    .all();

  return c.json({ submissions: rows.results });
});

// GET /api/v1/submissions/:subId — Get single submission with answers
submissions.get('/submissions/:subId', async (c) => {
  const db = c.env.DB;
  const subId = c.req.param('subId');

  const sub = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first() as any;
  if (!sub) {
    return notFound(c, 'Submission');
  }

  const mcRows = await db
    .prepare('SELECT question_number, student_answer, correct_answer, is_correct FROM mc_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(subId)
    .all();
  const openRows = await db
    .prepare('SELECT question_number, extracted_answer, ai_score, ai_feedback FROM open_answers WHERE submission_id = ? ORDER BY question_number')
    .bind(subId)
    .all();

  return c.json({
    submission_id: sub.id,
    exam_id: sub.exam_id,
    batch_id: sub.batch_id,
    student_name: sub.student_name,
    external_student_id: sub.external_student_id,
    external_exam_id: sub.external_exam_id,
    status: sub.status,
    mc_score: sub.mc_score,
    mc_total: sub.mc_total,
    open_score: sub.open_score,
    open_total: sub.open_total,
    total_score: sub.total_score,
    created_at: sub.created_at,
    mc_answers: mcRows.results,
    open_answers: openRows.results,
  });
});

// PATCH /api/v1/submissions/:subId — Update metadata only
submissions.patch('/submissions/:subId', async (c) => {
  const db = c.env.DB;
  const subId = c.req.param('subId');

  const sub = await db.prepare('SELECT id FROM submissions WHERE id = ?').bind(subId).first();
  if (!sub) {
    return notFound(c, 'Submission');
  }

  const body = await c.req.json<{
    student_name?: string;
    external_student_id?: string;
    external_exam_id?: string;
  }>().catch(() => null);

  if (!body) {
    return badRequest(c, 'Invalid JSON body');
  }

  const updates: string[] = [];
  const values: (string | null)[] = [];

  if (body.student_name !== undefined) {
    updates.push('student_name = ?');
    values.push(body.student_name);
  }
  if (body.external_student_id !== undefined) {
    updates.push('external_student_id = ?');
    values.push(body.external_student_id);
  }
  if (body.external_exam_id !== undefined) {
    updates.push('external_exam_id = ?');
    values.push(body.external_exam_id);
  }

  if (updates.length === 0) {
    return badRequest(c, 'No fields to update. Allowed: student_name, external_student_id, external_exam_id');
  }

  values.push(subId);
  await db
    .prepare(`UPDATE submissions SET ${updates.join(', ')} WHERE id = ?`)
    .bind(...values)
    .run();

  const updated = await db.prepare('SELECT * FROM submissions WHERE id = ?').bind(subId).first();
  return c.json(updated);
});

export default submissions;
