import { Hono } from 'hono';
import type { Env } from '../types';
import { notFound } from '../lib/errors';

const reports = new Hono<{ Bindings: Env }>();

// GET /api/v1/exams/:id/report — Aggregated JSON report
reports.get('/:id/report', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const exam = await db.prepare('SELECT * FROM exams WHERE id = ?').bind(examId).first() as any;
  if (!exam) return notFound(c, 'Exam');

  // All submissions for this exam
  const subs = await db
    .prepare('SELECT * FROM submissions WHERE exam_id = ? ORDER BY created_at')
    .bind(examId).all();

  const gradedSubs = subs.results.filter((s: any) => s.status === 'graded');

  // Per-student details
  const students = [];
  for (const sub of subs.results as any[]) {
    const mcRows = await db
      .prepare('SELECT question_number, student_answer, correct_answer, is_correct FROM mc_answers WHERE submission_id = ? ORDER BY question_number')
      .bind(sub.id).all();
    const openRows = await db
      .prepare('SELECT question_number, extracted_answer, ai_score, ai_feedback FROM open_answers WHERE submission_id = ? ORDER BY question_number')
      .bind(sub.id).all();

    students.push({
      submission_id: sub.id,
      student_name: sub.student_name,
      external_student_id: sub.external_student_id,
      status: sub.status,
      mc_score: sub.mc_score,
      mc_total: sub.mc_total,
      open_score: sub.open_score,
      open_total: sub.open_total,
      total_score: sub.total_score,
      mc_answers: mcRows.results,
      open_answers: openRows.results,
    });
  }

  // Averages from graded submissions
  let avgMcScore: number | null = null;
  let avgOpenScore: number | null = null;
  let avgTotalScore: number | null = null;

  if (gradedSubs.length > 0) {
    const mcScores = gradedSubs.filter((s: any) => s.mc_score !== null).map((s: any) => s.mc_score);
    const openScores = gradedSubs.filter((s: any) => s.open_score !== null).map((s: any) => s.open_score);
    const totalScores = gradedSubs.filter((s: any) => s.total_score !== null).map((s: any) => s.total_score);

    if (mcScores.length > 0) avgMcScore = Math.round((mcScores.reduce((a: number, b: number) => a + b, 0) / mcScores.length) * 100) / 100;
    if (openScores.length > 0) avgOpenScore = Math.round((openScores.reduce((a: number, b: number) => a + b, 0) / openScores.length) * 100) / 100;
    if (totalScores.length > 0) avgTotalScore = Math.round((totalScores.reduce((a: number, b: number) => a + b, 0) / totalScores.length) * 100) / 100;
  }

  // Per-MC-question stats: correct rate
  const mcQuestions = await db
    .prepare('SELECT question_number, question_text FROM mc_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId).all();

  const mcQuestionStats = [];
  for (const q of mcQuestions.results as any[]) {
    const stats = await db.prepare(
      `SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
       FROM mc_answers ma JOIN submissions s ON ma.submission_id = s.id
       WHERE s.exam_id = ? AND s.status = 'graded' AND ma.question_number = ?`
    ).bind(examId, q.question_number).first() as any;

    const total = stats?.total ?? 0;
    const correct = stats?.correct ?? 0;
    mcQuestionStats.push({
      question_number: q.question_number,
      question_text: q.question_text,
      correct_count: correct,
      total_count: total,
      correct_rate: total > 0 ? Math.round((correct / total) * 10000) / 100 : null,
    });
  }

  // Per-open-question stats: average score
  const openQuestions = await db
    .prepare('SELECT question_number, question_text, max_score FROM open_questions WHERE exam_id = ? ORDER BY question_number')
    .bind(examId).all();

  const openQuestionStats = [];
  for (const q of openQuestions.results as any[]) {
    const stats = await db.prepare(
      `SELECT AVG(oa.ai_score) as avg_score, COUNT(*) as total
       FROM open_answers oa JOIN submissions s ON oa.submission_id = s.id
       WHERE s.exam_id = ? AND s.status = 'graded' AND oa.question_number = ? AND oa.ai_score IS NOT NULL`
    ).bind(examId, q.question_number).first() as any;

    openQuestionStats.push({
      question_number: q.question_number,
      question_text: q.question_text,
      max_score: q.max_score,
      average_score: stats?.avg_score !== null ? Math.round(stats.avg_score * 100) / 100 : null,
      graded_count: stats?.total ?? 0,
    });
  }

  return c.json({
    exam_id: exam.id,
    title: exam.title,
    external_exam_id: exam.external_exam_id,
    total_submissions: subs.results.length,
    graded_submissions: gradedSubs.length,
    pending_submissions: subs.results.length - gradedSubs.length,
    average_mc_score: avgMcScore,
    average_open_score: avgOpenScore,
    average_total_score: avgTotalScore,
    mc_question_stats: mcQuestionStats,
    open_question_stats: openQuestionStats,
    submissions: students,
  });
});

// GET /api/v1/exams/:id/report/csv — CSV download
reports.get('/:id/report/csv', async (c) => {
  const db = c.env.DB;
  const examId = c.req.param('id');

  const exam = await db.prepare('SELECT id FROM exams WHERE id = ?').bind(examId).first();
  if (!exam) return notFound(c, 'Exam');

  const subs = await db
    .prepare('SELECT * FROM submissions WHERE exam_id = ? ORDER BY created_at')
    .bind(examId).all();

  const header = 'student_name,external_student_id,mc_score,mc_total,open_score,open_total,total_score,status';
  const rows = subs.results.map((s: any) => {
    const fields = [
      csvEscape(s.student_name ?? ''),
      csvEscape(s.external_student_id ?? ''),
      s.mc_score ?? '',
      s.mc_total ?? '',
      s.open_score ?? '',
      s.open_total ?? '',
      s.total_score ?? '',
      s.status,
    ];
    return fields.join(',');
  });

  const csv = [header, ...rows].join('\n');

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="exam-report-${examId}.csv"`,
    },
  });
});

function csvEscape(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export default reports;
