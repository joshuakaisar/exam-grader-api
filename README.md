# Exam Grader API

A self-contained exam grading REST API built on Cloudflare Workers + D1. It receives scanned answer sheets, extracts answers via AI-powered OCR, grades them against an answer key, and returns scores — all over HTTP. The consuming app needs **zero database changes**; integration is purely via REST.

```
┌─────────────────────┐         ┌──────────────────────────────┐
│  Your Existing App   │  HTTP   │  Exam Grader API              │
│  (students, exams,   │ ──────> │  (Cloudflare Workers)         │
│   grades)            │ <────── │                                │
└─────────────────────┘  JSON   │  ┌────────┐  ┌────┐           │
                                 │  │ D1 DB  │  │ AI │           │
                                 │  └────────┘  └────┘           │
                                 └──────────────────────────────┘
```

Scans are processed **in-memory** and discarded — only extracted answers are persisted. Supports multiple AI providers (Gemini, Anthropic, OpenAI) or a fully manual mode with no AI.

---

## Setup & Deployment

### Prerequisites

- [Cloudflare account](https://dash.cloudflare.com/sign-up) (free tier works)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/): `npm install -g wrangler`
- Node.js 18+

### 1. Clone & Install

```bash
git clone <repo-url>
cd exam-grader-api
npm install
```

### 2. Create D1 Database

```bash
npx wrangler d1 create exam-grader-db
```

Copy the `database_id` from the output into `wrangler.toml`.

Then run the schema migration:

```bash
npx wrangler d1 execute exam-grader-db --remote --file=schema.sql
```

### 3. Configure AI Provider (optional)

Choose one provider or skip for Manual Mode:

| Provider | Env Vars | Model | Cost |
|----------|----------|-------|------|
| **Gemini (recommended)** | `AI_PROVIDER=gemini` + `GEMINI_API_KEY` | gemini-2.5-flash-preview-04-17 | FREE tier (1,500 req/day) |
| **OpenAI** | `AI_PROVIDER=openai` + `OPENAI_API_KEY` | gpt-4o-mini | $0.15/$0.60 per 1M tokens |
| **Anthropic** | `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY` | claude-sonnet-4-20250514 | $3/$15 per 1M tokens |
| **Manual Mode** | Don't set any AI keys | — | Free |

Get a free Gemini key at https://aistudio.google.com.

Set secrets:

```bash
npx wrangler secret put API_SECRET_KEY
npx wrangler secret put GEMINI_API_KEY      # or ANTHROPIC_API_KEY / OPENAI_API_KEY
npx wrangler secret put AI_PROVIDER         # gemini | anthropic | openai
```

### 4. Run Locally

```bash
npx wrangler dev
```

Create a `.dev.vars` file for local secrets:

```
API_SECRET_KEY=your-dev-secret
GEMINI_API_KEY=your-gemini-key
AI_PROVIDER=gemini
```

### 5. Deploy

```bash
npx wrangler deploy
```

### 6. Admin UI

Visit `https://your-worker.workers.dev/admin` for a built-in testing harness.

---

## Authentication

All `/api/v1/*` endpoints (except `/api/v1/config`) require a Bearer token:

```
Authorization: Bearer YOUR_API_SECRET_KEY
```

---

## API Reference

### Configuration

#### `GET /api/v1/config`

Returns the current mode. **No auth required.**

```bash
curl https://your-worker.workers.dev/api/v1/config
```

```json
{
  "ai_enabled": true,
  "ai_provider": "gemini",
  "ocr_enabled": true,
  "ai_grading_enabled": true
}
```

---

### Exams

#### `POST /api/v1/exams`

Create an exam with MC and open-ended questions.

```bash
curl -X POST https://your-worker.workers.dev/api/v1/exams \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Deacons Exam — March 2026",
    "external_exam_id": "exam-456",
    "mc_questions": [
      {
        "question_number": 1,
        "question_text": "Who baptized Jesus?",
        "option_a": "Peter",
        "option_b": "John the Baptist",
        "option_c": "Paul",
        "option_d": "Moses",
        "correct_answer": "B"
      }
    ],
    "open_questions": [
      {
        "question_number": 1,
        "question_text": "Explain the significance of baptism.",
        "model_answer": "Baptism represents death to sin and resurrection to new life in Christ...",
        "max_score": 10
      }
    ]
  }'
```

Response `201`:

```json
{
  "id": "a1b2c3d4e5f6...",
  "title": "Deacons Exam — March 2026",
  "external_exam_id": "exam-456",
  "created_at": "2026-03-15T10:00:00.000Z",
  "mc_questions": [...],
  "open_questions": [...]
}
```

#### `GET /api/v1/exams`

List all exams. Optional filter: `?external_exam_id=exam-456`.

```bash
curl https://your-worker.workers.dev/api/v1/exams \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "exams": [
    { "id": "a1b2...", "title": "Deacons Exam — March 2026", "external_exam_id": "exam-456", "created_at": "..." }
  ]
}
```

#### `GET /api/v1/exams/:id`

Get exam with all questions and answer key.

```bash
curl https://your-worker.workers.dev/api/v1/exams/EXAM_ID \
  -H "Authorization: Bearer $TOKEN"
```

#### `PUT /api/v1/exams/:id`

Update an exam (replaces all questions).

```bash
curl -X PUT https://your-worker.workers.dev/api/v1/exams/EXAM_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "title": "Updated Title", "mc_questions": [...], "open_questions": [...] }'
```

#### `DELETE /api/v1/exams/:id`

Delete an exam and all associated submissions, answers, and scores.

```bash
curl -X DELETE https://your-worker.workers.dev/api/v1/exams/EXAM_ID \
  -H "Authorization: Bearer $TOKEN"
```

```json
{ "success": true }
```

---

### Submissions (Single)

#### `POST /api/v1/exams/:id/submissions`

Upload a scanned answer sheet. Multipart form data.

```bash
curl -X POST https://your-worker.workers.dev/api/v1/exams/EXAM_ID/submissions \
  -H "Authorization: Bearer $TOKEN" \
  -F "scan=@answer-sheet.jpg" \
  -F "student_name=Marina Hanna" \
  -F "external_student_id=stu-001"
```

Response `201`:

```json
{
  "submission_id": "sub-abc123...",
  "exam_id": "EXAM_ID",
  "student_name": "Marina Hanna",
  "external_student_id": "stu-001",
  "external_exam_id": null,
  "status": "review",
  "extracted_answers": {
    "mc_answers": [{ "question_number": 1, "answer": "B" }],
    "open_answers": [{ "question_number": 1, "answer": "Baptism represents..." }]
  }
}
```

In Manual Mode, `status` is `manual_entry` and answers are empty.

#### `GET /api/v1/exams/:id/submissions`

List all submissions for an exam.

```bash
curl https://your-worker.workers.dev/api/v1/exams/EXAM_ID/submissions \
  -H "Authorization: Bearer $TOKEN"
```

#### `GET /api/v1/submissions/:id`

Get a single submission with answers, scores, and metadata.

```bash
curl https://your-worker.workers.dev/api/v1/submissions/SUB_ID \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "submission_id": "sub-abc123...",
  "exam_id": "EXAM_ID",
  "student_name": "Marina Hanna",
  "external_student_id": "stu-001",
  "status": "graded",
  "mc_score": 8,
  "mc_total": 10,
  "open_score": 7.5,
  "open_total": 10,
  "total_score": 77.5,
  "mc_answers": [
    { "question_number": 1, "student_answer": "B", "correct_answer": "B", "is_correct": 1 }
  ],
  "open_answers": [
    { "question_number": 1, "extracted_answer": "Baptism represents...", "ai_score": 7.5, "ai_feedback": "Good but missing..." }
  ]
}
```

---

### Submissions (Batch)

#### `POST /api/v1/exams/:id/submissions/batch`

Upload multiple scans at once.

```bash
curl -X POST https://your-worker.workers.dev/api/v1/exams/EXAM_ID/submissions/batch \
  -H "Authorization: Bearer $TOKEN" \
  -F "scans=@scan1.jpg" \
  -F "scans=@scan2.jpg" \
  -F "scans=@scan3.jpg" \
  -F 'metadata=[{"filename":"scan1.jpg","student_name":"Marina Hanna","external_student_id":"stu-001"},{"filename":"scan2.jpg","student_name":"George Mikhail"}]' \
  -F "external_exam_id=exam-456"
```

Response `201`:

```json
{
  "batch_id": "batch-uuid",
  "total": 3,
  "processed": 3,
  "failed": 0,
  "submissions": [
    { "submission_id": "sub-1", "student_name": "Marina Hanna", "status": "review", "extracted_answers": {...} },
    { "submission_id": "sub-2", "student_name": "George Mikhail", "status": "review", "extracted_answers": {...} },
    { "submission_id": "sub-3", "student_name": null, "status": "review", "extracted_answers": {...} }
  ]
}
```

#### `POST /api/v1/exams/:id/submissions/batch/grade`

Grade all `confirmed` submissions for an exam.

```bash
curl -X POST https://your-worker.workers.dev/api/v1/exams/EXAM_ID/submissions/batch/grade \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "graded": 3,
  "results": [
    { "submission_id": "sub-1", "status": "graded", "mc_score": 8, "mc_total": 10, "open_score": 7, "open_total": 10, "total_score": 75.0 }
  ]
}
```

---

### Grading

#### `PUT /api/v1/submissions/:id/answers`

Confirm or correct extracted answers. Sets status to `confirmed`.

```bash
curl -X PUT https://your-worker.workers.dev/api/v1/submissions/SUB_ID/answers \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "mc_answers": [{ "question_number": 1, "answer": "B" }],
    "open_answers": [{ "question_number": 1, "answer": "Baptism represents death to sin..." }]
  }'
```

#### `POST /api/v1/submissions/:id/grade`

Trigger grading on a confirmed submission.

```bash
curl -X POST https://your-worker.workers.dev/api/v1/submissions/SUB_ID/grade \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "submission_id": "SUB_ID",
  "status": "graded",
  "mc_score": 8,
  "mc_total": 10,
  "open_score": 7.5,
  "open_total": 10,
  "total_score": 77.5
}
```

#### `GET /api/v1/submissions/:id/results`

Full grading results with per-question breakdown.

```bash
curl https://your-worker.workers.dev/api/v1/submissions/SUB_ID/results \
  -H "Authorization: Bearer $TOKEN"
```

#### `PUT /api/v1/submissions/:id/open-scores`

Manually score open-ended questions (Manual Mode or override AI scores).

```bash
curl -X PUT https://your-worker.workers.dev/api/v1/submissions/SUB_ID/open-scores \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "scores": [
      { "question_number": 1, "score": 8, "feedback": "Good answer" },
      { "question_number": 2, "score": 6, "feedback": "Missing key points" }
    ]
  }'
```

---

### Submission Metadata

#### `PATCH /api/v1/submissions/:id`

Update student name or external IDs. Cannot change answers or scores.

```bash
curl -X PATCH https://your-worker.workers.dev/api/v1/submissions/SUB_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "student_name": "Marina Hanna", "external_student_id": "stu-001" }'
```

---

### Reports

#### `GET /api/v1/exams/:id/report`

Aggregated report with per-student and per-question stats.

```bash
curl https://your-worker.workers.dev/api/v1/exams/EXAM_ID/report \
  -H "Authorization: Bearer $TOKEN"
```

#### `GET /api/v1/exams/:id/report/csv`

Same data as CSV download.

```bash
curl -o report.csv https://your-worker.workers.dev/api/v1/exams/EXAM_ID/report/csv \
  -H "Authorization: Bearer $TOKEN"
```

---

## Integration Guide

### AI Mode — Single Submission Flow

```javascript
const API = 'https://your-worker.workers.dev';
const TOKEN = 'your-api-secret';
const headers = { 'Authorization': `Bearer ${TOKEN}` };

// 1. Create exam (once)
const exam = await fetch(`${API}/api/v1/exams`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    title: 'Deacons Exam',
    external_exam_id: 'exam-456',
    mc_questions: [
      { question_number: 1, question_text: 'Who baptized Jesus?',
        option_a: 'Peter', option_b: 'John the Baptist', option_c: 'Paul', option_d: 'Moses',
        correct_answer: 'B' }
    ],
    open_questions: [
      { question_number: 1, question_text: 'Explain the significance of baptism.',
        model_answer: 'Baptism represents death to sin and new life in Christ.', max_score: 10 }
    ]
  })
}).then(r => r.json());

// 2. Upload scan
const formData = new FormData();
formData.append('scan', fileInput.files[0]);
formData.append('student_name', 'Marina Hanna');
formData.append('external_student_id', 'stu-001');

const submission = await fetch(`${API}/api/v1/exams/${exam.id}/submissions`, {
  method: 'POST',
  headers,
  body: formData
}).then(r => r.json());
// submission.status === 'review', submission.extracted_answers has OCR results

// 3. Review & confirm answers (optionally correct misreads)
await fetch(`${API}/api/v1/submissions/${submission.submission_id}/answers`, {
  method: 'PUT',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify(submission.extracted_answers) // or corrected version
});

// 4. Grade
const grade = await fetch(`${API}/api/v1/submissions/${submission.submission_id}/grade`, {
  method: 'POST', headers
}).then(r => r.json());
// grade.total_score is the percentage

// 5. Get full results
const results = await fetch(`${API}/api/v1/submissions/${submission.submission_id}/results`, {
  headers
}).then(r => r.json());
```

### AI Mode — Batch Submission Flow

```javascript
// Upload multiple scans
const formData = new FormData();
scanFiles.forEach(f => formData.append('scans', f));
formData.append('metadata', JSON.stringify(
  scanFiles.map((f, i) => ({ filename: f.name, student_name: students[i].name, external_student_id: students[i].id }))
));
formData.append('external_exam_id', 'exam-456');

const batch = await fetch(`${API}/api/v1/exams/${examId}/submissions/batch`, {
  method: 'POST', headers, body: formData
}).then(r => r.json());

// Review each submission, then confirm answers...
for (const sub of batch.submissions) {
  await fetch(`${API}/api/v1/submissions/${sub.submission_id}/answers`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(sub.extracted_answers)
  });
}

// Grade all confirmed at once
const graded = await fetch(`${API}/api/v1/exams/${examId}/submissions/batch/grade`, {
  method: 'POST', headers
}).then(r => r.json());
```

### Manual Mode — No AI

```javascript
// Check mode
const config = await fetch(`${API}/api/v1/config`).then(r => r.json());
// config.ai_enabled === false

// Upload (scan is discarded)
const formData = new FormData();
formData.append('scan', fileInput.files[0]); // optional, will be discarded
formData.append('student_name', 'Marina Hanna');

const sub = await fetch(`${API}/api/v1/exams/${examId}/submissions`, {
  method: 'POST', headers, body: formData
}).then(r => r.json());
// sub.status === 'manual_entry', answers are empty

// Manually enter all answers
await fetch(`${API}/api/v1/submissions/${sub.submission_id}/answers`, {
  method: 'PUT',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    mc_answers: [{ question_number: 1, answer: 'B' }],
    open_answers: [{ question_number: 1, answer: 'Student wrote this...' }]
  })
});

// Grade (MC is auto-graded, open-ended scores are null)
await fetch(`${API}/api/v1/submissions/${sub.submission_id}/grade`, {
  method: 'POST', headers
});

// Manually score open-ended
await fetch(`${API}/api/v1/submissions/${sub.submission_id}/open-scores`, {
  method: 'PUT',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    scores: [{ question_number: 1, score: 8, feedback: 'Good answer' }]
  })
});
```

### Assign Student After Grading

```javascript
await fetch(`${API}/api/v1/submissions/${subId}`, {
  method: 'PATCH',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    student_name: 'Marina Hanna',
    external_student_id: 'stu-001'
  })
});
```

---

## TypeScript Types

All request/response types are exported from `src/types.ts`:

- `Env` — Worker environment bindings
- `Exam`, `McQuestion`, `OpenQuestion` — Database models
- `ExamContext` — AI provider context
- `CreateExamRequest`, `CreateExamResponse` — Exam CRUD
- `ExtractedAnswers` — OCR output format
- `SubmissionUploadResponse`, `BatchUploadResponse` — Upload results
- `ConfirmAnswersRequest` — Answer confirmation
- `ManualScoresRequest` — Manual open-ended scoring
- `GradeResponse` — Grading result
- `SubmissionResults` — Full submission with answers and scores
- `ExamReport` — Aggregated exam report
- `ApiConfig` — Mode detection
- `ErrorResponse` — Error format

---

## Error Handling

All errors return:

```json
{
  "error": "Description of the error",
  "details": "Optional additional context"
}
```

| Status | Meaning |
|--------|---------|
| `200` | Success |
| `201` | Created |
| `400` | Bad request (missing/invalid fields) |
| `401` | Unauthorized (missing/invalid Bearer token) |
| `404` | Resource not found |
| `422` | Unprocessable (e.g., grading a non-confirmed submission) |
| `500` | Internal server error |

---

## Status Flow

```
AI Mode:      pending → review → confirmed → graded
Manual Mode:  pending → manual_entry → confirmed → graded
```

- `review` — AI extracted answers, awaiting human review
- `manual_entry` — No AI, awaiting manual answer entry
- `confirmed` — Answers locked in, ready for grading
- `graded` — Scores computed
