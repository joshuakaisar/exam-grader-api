# Exam Grader API (Claude Code Prompt)

Build an exam grading API service as a standalone Cloudflare Workers project. This is a POC meant to be consumed by an existing church servants preparation web app. The primary deliverable is a clean REST API. Include a minimal admin UI only for testing/demo purposes.

**Use MCP servers for infrastructure:**
- **Cloudflare Developer Platform MCP** (`https://mcp.cloudflare.com/mcp`) — Use this to create D1 databases, query databases, and manage Workers.

**Use Wrangler CLI** for local development and deployment (`npx wrangler`).

---

## Architecture: API-First on Cloudflare

This service is fully self-contained. It uses Cloudflare D1 (SQLite database) and Workers (compute/API hosting). Consuming apps make HTTP requests to this API — they do NOT need any database changes, shared tables, or direct Cloudflare access. The integration is purely over HTTP.

The consuming app already has its own database with students and exams. This grading API is a processing service: it receives scanned answer sheets, extracts answers via OCR (processing images in-memory without storing them), grades them, and returns scores. The consuming app maps those scores back to its own students and exams using pass-through external IDs.

All endpoints live under `/api/v1/` as RESTful route handlers. Authenticate API requests with a Bearer token (`API_SECRET_KEY` env var/secret).

### Tech Stack
- **Cloudflare Workers** — API hosting (TypeScript)
- **Cloudflare D1** — SQLite database
- **Hono** — Lightweight web framework for Workers (routing, middleware, etc.)
- **Wrangler** — CLI for local dev and deployment

### Environment Variables / Secrets (set via `wrangler secret put` or dashboard)
- `AI_PROVIDER` — **(OPTIONAL)** Which AI provider to use: `gemini` (default), `anthropic`, or `openai`. If not set, defaults to `gemini`.
- `GEMINI_API_KEY` — **(OPTIONAL)** Google Gemini API key. Free tier available at https://aistudio.google.com. This is the recommended default for low-cost/free usage.
- `ANTHROPIC_API_KEY` — **(OPTIONAL)** Anthropic Claude API key.
- `OPENAI_API_KEY` — **(OPTIONAL)** OpenAI API key.
- `API_SECRET_KEY` — Shared secret for Bearer token auth on all API endpoints.

If NONE of the AI API keys are set, the app runs in Manual Mode (no OCR, no AI grading).

### Wrangler Config (`wrangler.toml`)
```toml
name = "exam-grader-api"
main = "src/index.ts"
compatibility_date = "2024-12-01"

[[d1_databases]]
binding = "DB"
database_name = "exam-grader-db"
database_id = "<created-via-mcp-or-wrangler>"
```

---

## Multi-Provider AI Support

The app supports multiple AI providers for OCR and grading. Build an abstraction layer (`src/lib/ai-provider.ts`) so the rest of the codebase never calls a specific provider directly.

### Provider Interface
```typescript
interface AIProvider {
  extractAnswersFromScan(imageBase64: string, examContext: ExamContext): Promise<ExtractedAnswers>;
  gradeOpenEndedAnswer(studentAnswer: string, modelAnswer: string, questionText: string): Promise<{ score: number; feedback: string }>;
}
```

### Supported Providers and Models

**Google Gemini (recommended default — has free tier)**
- Model: `gemini-2.5-flash-preview-04-17`
- Vision: Supports inline image data for OCR
- Cost: FREE tier (1,500 requests/day, no credit card). Paid: $0.15/$0.60 per 1M tokens.
- Best for: Church/nonprofit use — the free tier alone handles grading ~30 students per exam with room to spare.
- Note: Use direct REST API calls to Gemini (via `fetch`) since we're in a Workers environment — don't use the `@google/generative-ai` npm package as it may not be Workers-compatible. Use `https://generativelanguage.googleapis.com/v1beta/models/` endpoints.

**Anthropic Claude**
- Model: `claude-sonnet-4-20250514`
- Vision: Base64 image content blocks via REST API
- Cost: $3/$15 per 1M tokens (Sonnet), $1/$5 (Haiku 4.5)

**OpenAI**
- Model: `gpt-4o-mini`
- Vision: Base64 image input via REST API
- Cost: $0.15/$0.60 per 1M tokens.

**Important:** Since this runs on Cloudflare Workers, use direct `fetch()` calls to each provider's REST API rather than their Node.js SDKs, which may rely on Node-specific APIs not available in the Workers runtime. Implement each provider as a class that uses `fetch()` to call the respective API.

### Provider Selection Logic
```typescript
function getAIProvider(env: Env): AIProvider | null {
  const provider = env.AI_PROVIDER || 'gemini';
  
  switch (provider) {
    case 'gemini':
      if (!env.GEMINI_API_KEY) return null;
      return new GeminiProvider(env.GEMINI_API_KEY);
    case 'anthropic':
      if (!env.ANTHROPIC_API_KEY) return null;
      return new AnthropicProvider(env.ANTHROPIC_API_KEY);
    case 'openai':
      if (!env.OPENAI_API_KEY) return null;
      return new OpenAIProvider(env.OPENAI_API_KEY);
    default:
      return null; // Manual mode
  }
}
```

If `getAIProvider()` returns null, the app falls back to Manual Mode.

---

## AI Mode vs Manual Mode

The app operates in two modes depending on whether a valid AI API key is configured:

### AI Mode (any AI API key is set)
- **OCR extraction**: Scanned answer sheets are sent to the configured AI provider's vision model to extract answers automatically
- **AI grading**: Open-ended questions are graded by AI with scores and feedback
- **MC auto-grading**: Works as normal

### Manual Mode (no AI API keys set)
- **No OCR**: The scan is NOT processed or stored. The API returns the submission with status `manual_entry`. The consuming app must provide all answers manually via `PUT /api/v1/submissions/:id/answers`.
- **No AI grading**: Open-ended questions are NOT scored by AI. Instead, when grading is triggered, MC is auto-graded as normal, but open-ended questions are returned with `ai_score: null` and `ai_feedback: null`. The consuming app must provide manual scores via:
  - `PUT /api/v1/submissions/:id/open-scores` — Admin manually scores open-ended questions:
    ```json
    {
      "scores": [
        { "question_number": 1, "score": 8, "feedback": "Good answer" },
        { "question_number": 2, "score": 6, "feedback": "Missing key points" }
      ]
    }
    ```
- **MC auto-grading**: Still works — comparing answers to the key requires no AI

### Mode Detection
- Add a `GET /api/v1/config` endpoint that returns the current mode and active provider:
  ```json
  {
    "ai_enabled": true,
    "ai_provider": "gemini",
    "ocr_enabled": true,
    "ai_grading_enabled": true
  }
  ```
  The consuming app should call this on startup to know which UI flow to show.

### Status Flow by Mode
- **AI Mode**: `pending` → `review` → `confirmed` → `graded`
- **Manual Mode**: `pending` → `manual_entry` → `confirmed` → `graded` (with open-ended scores added manually before or after)

---

## External ID Pass-Through

The grading API accepts optional external identifiers from the consuming app. It stores them and returns them in all responses but never validates or enforces them. The consuming app uses these to map grades back to its own exams and students.

- `external_exam_id` (string, optional) — The exam's ID in the consuming app's database
- `external_student_id` (string, optional) — The student's ID in the consuming app's database
- `student_name` (string, optional) — Display name for reference

These fields appear on both the exam creation and submission endpoints.

---

## API Endpoints

### Configuration

- `GET /api/v1/config` — Returns the current mode. Does NOT require Bearer token auth.

### Exams

- `POST /api/v1/exams` — Create an exam with MC questions and open-ended questions (including answer key/rubric) in a single JSON request. Accepts optional `external_exam_id`.
- `GET /api/v1/exams` — List all exams. Supports query param `?external_exam_id=xxx`.
- `GET /api/v1/exams/:id` — Get exam details with all questions and answer key.
- `PUT /api/v1/exams/:id` — Update an exam.
- `DELETE /api/v1/exams/:id` — Delete an exam and all associated data.

### Submissions (Single)

- `POST /api/v1/exams/:id/submissions` — Upload a single scanned answer sheet. Multipart form fields:
  - `scan` (file, required) — The scanned image (JPEG, PNG, or PDF)
  - `student_name` (string, optional)
  - `external_student_id` (string, optional)
  - `external_exam_id` (string, optional)
  - **Scan is processed in-memory and NOT stored.** The image is converted to base64, sent to the AI provider for OCR, and then discarded. The extracted answers are what gets persisted in D1.
  - In Manual Mode (no AI key), the scan is discarded immediately and the submission is created with empty answers for manual entry.
  - Returns the submission with extracted answers and status `review` (or `manual_entry` in manual mode)

- `GET /api/v1/exams/:id/submissions` — List all submissions for an exam.
- `GET /api/v1/submissions/:id` — Get a single submission with extracted answers, scores, and external IDs.

### Submissions (Batch)

- `POST /api/v1/exams/:id/submissions/batch` — Upload multiple scanned answer sheets. Multipart form fields:
  - `scans` (files, required) — Multiple scan image files
  - `metadata` (JSON string, optional) — Array of objects mapping each file to student info, matched by index:
    ```json
    [
      { "filename": "scan1.jpg", "student_name": "Marina Hanna", "external_student_id": "stu-001" },
      { "filename": "scan2.jpg", "student_name": "George Mikhail", "external_student_id": "stu-002" },
      { "filename": "scan3.jpg" }
    ]
    ```
  - `external_exam_id` (string, optional) — Applied to all submissions in the batch
  - Process each scan sequentially through the OCR pipeline
  - Return an array of submission results with per-scan status:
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

- `POST /api/v1/exams/:id/submissions/batch/grade` — Grade all submissions in `confirmed` status for this exam.

### Grading

- `PUT /api/v1/submissions/:id/answers` — Confirm or correct extracted answers after review. Updates status to `confirmed`.
- `POST /api/v1/submissions/:id/grade` — Trigger grading on a confirmed submission.
- `GET /api/v1/submissions/:id/results` — Full grading results.
- `PUT /api/v1/submissions/:id/open-scores` — Manually score open-ended questions (Manual Mode or to override AI scores).

### Submission Metadata

- `PATCH /api/v1/submissions/:id` — Update submission metadata only (external_student_id, external_exam_id, student_name). Cannot change answers or scores.

### Reports

- `GET /api/v1/exams/:id/report` — Aggregated report as JSON.
- `GET /api/v1/exams/:id/report/csv` — Same data as CSV download.

---

## OCR + AI Grading Pipeline

The pipeline uses the configured AI provider (via `src/lib/ai-provider.ts`) and adapts based on whether an AI key is configured.

### Step 1: Extract (on submission upload)

**AI Mode:** Read the uploaded scan from the multipart form data, convert to base64 in-memory, send to the AI provider's vision model. The image is NOT stored — it's processed and discarded. Prompt the model to:
- Look at the scanned answer sheet image
- Extract all multiple-choice answers (map each question number to A/B/C/D)
- Extract all open-ended answers (map each question number to the student's written response text)
- Return structured JSON:
  ```json
  {
    "mc_answers": [{"question_number": 1, "answer": "B"}, ...],
    "open_answers": [{"question_number": 1, "answer": "extracted text..."}, ...]
  }
  ```
Store extracted answers in D1 with submission status `review`.

**Manual Mode:** The scan is discarded (not stored). Create submission with status `manual_entry` and empty answer arrays.

### Step 2: Review / Manual Entry (human in the loop)
The consuming app calls `GET /api/v1/submissions/:id` to see extracted answers (AI mode) or empty answers (Manual mode). Admin reviews, corrects, or enters answers. Then calls `PUT /api/v1/submissions/:id/answers`. Status → `confirmed`.

### Step 3: Grade (on explicit trigger)
When `POST /api/v1/submissions/:id/grade` is called:
- Compare MC answers to answer key, compute MC score (works in both modes)
- **AI Mode:** Send each open-ended answer + model answer/rubric to the AI provider. Store returned score (0-10) and feedback.
- **Manual Mode:** Set open-ended scores to null. Admin provides via `PUT /api/v1/submissions/:id/open-scores`.
- Update submission status to `graded` (once both MC and open-ended scores exist)

---

## D1 Database Schema

Create the D1 database called `exam-grader-db` via Cloudflare MCP or Wrangler, then run these statements to create the schema:

```sql
-- Exams
CREATE TABLE exams (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  title TEXT NOT NULL,
  external_exam_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Multiple choice questions (answer key)
CREATE TABLE mc_questions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_number INTEGER NOT NULL,
  question_text TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_answer TEXT NOT NULL CHECK (correct_answer IN ('A','B','C','D'))
);

-- Open-ended questions (answer key / rubric)
CREATE TABLE open_questions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_number INTEGER NOT NULL,
  question_text TEXT NOT NULL,
  model_answer TEXT NOT NULL,
  max_score INTEGER NOT NULL DEFAULT 10
);

-- Student submissions
CREATE TABLE submissions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  batch_id TEXT,
  student_name TEXT,
  external_student_id TEXT,
  external_exam_id TEXT,
  mc_score INTEGER,
  mc_total INTEGER,
  open_score REAL,
  open_total REAL,
  total_score REAL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','review','manual_entry','confirmed','graded','failed')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- Extracted / confirmed MC answers per submission
CREATE TABLE mc_answers (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  question_number INTEGER NOT NULL,
  student_answer TEXT,
  correct_answer TEXT,
  is_correct INTEGER
);

-- Extracted / confirmed open-ended answers per submission
CREATE TABLE open_answers (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  question_number INTEGER NOT NULL,
  extracted_answer TEXT,
  ai_score REAL,
  ai_feedback TEXT
);

-- Indexes
CREATE INDEX idx_submissions_external_student ON submissions(external_student_id);
CREATE INDEX idx_submissions_external_exam ON submissions(external_exam_id);
CREATE INDEX idx_exams_external ON exams(external_exam_id);
CREATE INDEX idx_mc_questions_exam ON mc_questions(exam_id);
CREATE INDEX idx_open_questions_exam ON open_questions(exam_id);
CREATE INDEX idx_mc_answers_submission ON mc_answers(submission_id);
CREATE INDEX idx_open_answers_submission ON open_answers(submission_id);
CREATE INDEX idx_submissions_exam ON submissions(exam_id);
```

Note: D1 uses SQLite, so use SQLite-compatible types (TEXT for UUIDs, INTEGER for booleans, REAL for decimals). No native UUID type — generate IDs using `lower(hex(randomblob(16)))` or generate UUIDs in application code.

---

## Minimal Admin UI (testing harness only)

Build a simple SPA served by the Worker at `/admin`. Use plain HTML + Tailwind (via CDN) + vanilla JS. Keep it minimal — this is NOT production UI, just for testing the full flow:
- Check `/api/v1/config` on load and adapt UI based on mode (AI vs Manual)
- Create exams with MC + open-ended answer keys
- Upload single or batch scans
- **AI Mode**: After upload, immediately show the auto-extracted answers for review. Admin corrects misreads before confirming. (The scan is not stored — extraction happens at upload time.)
- **Manual Mode**: After upload attempt, show empty answer fields for manual entry (scan is discarded since there's no AI to process it)
- Trigger grading (MC auto-graded in both modes)
- **Manual Mode**: Show fields to manually score open-ended questions
- View results with AI feedback (AI Mode) or manual feedback (Manual Mode)
- Assign student names/IDs after the fact

Since this is served from a Worker, keep it as a static HTML page with inline JS that calls the API. No build step needed.

---

## README.md — CRITICAL, be thorough

Generate a comprehensive `README.md` that serves as the integration guide for the team consuming this API. It must include:

### 1. Overview
- What this service does (1-2 paragraphs)
- Architecture diagram (text/ASCII):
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
- Emphasize: **zero database changes required on the consuming side**

### 2. Setup & Deployment
- Prerequisites: Cloudflare account (free), Wrangler CLI
- **AI Provider Setup** — document all options:
  - **Gemini (recommended — FREE)**: Get key at https://aistudio.google.com. Set `AI_PROVIDER=gemini` + `GEMINI_API_KEY`. Free tier: 1,500 req/day.
  - **OpenAI**: `AI_PROVIDER=openai` + `OPENAI_API_KEY`. GPT-4o mini.
  - **Anthropic**: `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`. Claude Sonnet.
  - **No AI (Manual Mode)**: Don't set any AI keys.
- How to create D1 database
- How to deploy: `wrangler deploy`
- How to run locally: `wrangler dev`

### 3. Authentication
- Bearer token auth: `Authorization: Bearer YOUR_API_SECRET_KEY`

### 4. Complete API Reference
For EVERY endpoint: method + path, description, request/response types, example curl, example response JSON.

### 5. Integration Guide: "How to Consume This API"

Document all flows:
- **AI Mode — Single Submission**
- **AI Mode — Batch Submission**
- **Manual Mode — No AI**
- **Assign student after grading**

Include JavaScript (fetch) code examples for each flow.

### 6. TypeScript Types
Export a `src/types.ts` file with all request/response types:
- `Exam`, `McQuestion`, `OpenQuestion`
- `CreateExamRequest`, `CreateExamResponse`
- `SubmissionUploadResponse`, `BatchUploadResponse`
- `ExtractedAnswers`, `ConfirmAnswersRequest`
- `ManualScoresRequest`
- `GradeResponse`, `SubmissionResults`
- `ExamReport`, `ErrorResponse`, `ApiConfig`

### 7. Error Handling
Error format: `{ "error": "string", "details": "optional" }`
Status codes: 200, 201, 400, 401, 404, 422, 500

---

## Project Configuration Files

### CLAUDE.md
Create a `CLAUDE.md` file at the project root:
- Project overview: exam grading API for church servants preparation
- Tech stack: Cloudflare Workers + D1, Hono framework, multi-provider AI (Gemini/Claude/OpenAI — all optional)
- Architecture: API-first, self-contained, all data in D1. Scans are processed in-memory and discarded — not stored.
- AI provider abstraction: all AI calls go through `src/lib/ai-provider.ts`, using direct `fetch()` calls to provider REST APIs (no Node SDKs in Workers)
- Key directories: `src/` for all source, `src/routes/` for API handlers, `src/lib/` for utilities
- Environment: secrets set via `wrangler secret put`, bindings in `wrangler.toml`
- How to run: `wrangler dev`, how to deploy: `wrangler deploy`
- The two modes (AI vs Manual) and detection logic
- D1 uses SQLite syntax, scans are processed in-memory and discarded (not stored), IDs are hex-encoded random blobs

### agents.md
Define specialized agents:
- **api-agent**: Builds/modifies route handlers in `src/routes/`. Knows Hono patterns, auth middleware, D1 queries, multipart parsing, in-memory image processing.
- **grading-agent**: OCR and AI grading pipeline. Constructs prompts for vision and grading via `fetch()` to Gemini/Claude/OpenAI REST APIs. Manages status state machine.
- **db-agent**: D1 schema, migrations, queries. Knows SQLite syntax and D1 limitations.
- **docs-agent**: README, API docs, curl examples, TypeScript types.

### skills.md
Define reusable workflows:
- **add-endpoint**: Create handler in `src/routes/`, add Hono route, add auth, validate, query D1, return consistent format, update types, update README.
- **add-db-table**: Define SQLite schema, run via `wrangler d1 execute`, update types.
- **update-grading-prompt**: Modify prompts in `src/lib/ai-provider.ts`, test across providers.
- **add-ai-provider**: Implement `AIProvider` interface with `fetch()` calls, add env var, update config endpoint, update README.
- **test-api-flow**: End-to-end curl sequence: create exam → upload scan → review → grade → results.
- **deploy**: `wrangler deploy`, verify secrets, smoke test `/api/v1/config`.

---

## Technical Requirements
- All source code in `src/`, entry point `src/index.ts`
- Use **Hono** framework for routing, middleware, request parsing
- Use D1 binding (`env.DB`) for all database operations
- **No file storage**: Scan images are received via multipart upload, processed in-memory (converted to base64 for AI OCR), and discarded. Only the extracted answers are persisted in D1.
- Build AI provider abstraction using direct `fetch()` calls — NO Node.js SDKs (Workers runtime doesn't support all Node APIs)
- Default to Gemini (`gemini-2.5-flash-preview-04-17`) as recommended provider
- Multipart form parsing for scan uploads (Hono has built-in support)
- Bearer token auth middleware for all `/api/v1/*` routes except `/api/v1/config`
- Consistent error format: `{ error: string, details?: any }`
- Proper HTTP status codes
- Types file exported for consuming app
- Deploy via `wrangler deploy`
