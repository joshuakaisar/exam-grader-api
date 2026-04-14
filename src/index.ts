import { Hono } from 'hono';
import type { Env } from './types';
import { bearerAuth } from './lib/auth';
import { adminHTML } from './admin';
import configRoutes from './routes/config';
import examRoutes from './routes/exams';
import submissionRoutes from './routes/submissions';
import gradingRoutes from './routes/grading';
import reportRoutes from './routes/reports';

const app = new Hono<{ Bindings: Env }>();

// Global error handler
app.onError((err, c) => {
  console.error('Unhandled error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

// Health check
app.get('/', (c) => {
  return c.json({ status: 'ok', service: 'exam-grader-api' });
});

// Admin UI — static HTML testing harness
app.get('/admin', (c) => {
  return c.html(adminHTML);
});

// Config — no auth required
app.route('/api/v1/config', configRoutes);

// Auth middleware for all other /api/v1/* routes
app.use('/api/v1/*', bearerAuth);

// Exam routes
app.route('/api/v1/exams', examRoutes);

// Submission routes — exam-scoped (POST /:id/submissions, GET /:id/submissions)
// and standalone (GET /submissions/:subId, PATCH /submissions/:subId)
app.route('/api/v1/exams', submissionRoutes);
app.route('/api/v1', submissionRoutes);

// Grading routes — confirm answers, grade, results, open-scores, batch grade
app.route('/api/v1', gradingRoutes);
app.route('/api/v1/exams', gradingRoutes);

// Report routes — JSON report and CSV export
app.route('/api/v1/exams', reportRoutes);

export default app;
