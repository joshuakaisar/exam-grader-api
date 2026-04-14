# Exam Grader API

Exam grading REST API for a church servants preparation web app. POC service that receives scanned answer sheets, extracts answers via AI OCR, grades them, and returns scores — all over HTTP.

## Tech Stack

- **Cloudflare Workers** — API hosting (TypeScript)
- **Cloudflare D1** — SQLite database
- **Hono** — Web framework (routing, middleware, multipart parsing)
- **Wrangler** — CLI for local dev (`wrangler dev`) and deployment (`wrangler deploy`)
- **Multi-provider AI** — Gemini (default/free), Anthropic Claude, OpenAI — all optional

## Architecture

- API-first, self-contained. All data in D1. No shared tables with consuming apps.
- Scans are processed **in-memory** and discarded — not stored. Only extracted answers persist.
- External IDs (`external_exam_id`, `external_student_id`) are pass-through; never validated.
- All AI calls go through the provider abstraction in `src/lib/ai-provider.ts`, using direct `fetch()` to REST APIs (no Node SDKs — Workers runtime).

## Directory Structure

```
src/
  index.ts          — Entry point, Hono app, route mounting
  admin.ts          — Admin UI HTML (inline JS + Tailwind CDN)
  types.ts          — All TypeScript interfaces
  routes/
    config.ts       — GET /api/v1/config (mode detection, no auth)
    exams.ts        — CRUD for exams + questions
    submissions.ts  — Upload (single + batch), list, get, patch metadata
    grading.ts      — Confirm answers, grade, results, manual scores, batch grade
    reports.ts      — JSON report + CSV export
  lib/
    ai-provider.ts  — AIProvider interface + Gemini/Anthropic/OpenAI implementations
    auth.ts         — Bearer token middleware
    errors.ts       — Error response helpers
```

## Environment Variables

Set via `wrangler secret put` or `.dev.vars` for local:

- `API_SECRET_KEY` — Bearer token for all authenticated endpoints
- `AI_PROVIDER` — `gemini` (default), `anthropic`, or `openai`
- `GEMINI_API_KEY` — Google Gemini key (free tier available)
- `ANTHROPIC_API_KEY` — Anthropic Claude key
- `OPENAI_API_KEY` — OpenAI key

If no AI keys are set, the app runs in **Manual Mode** (no OCR, no AI grading).

## Commands

- `npx wrangler dev` — Run locally
- `npx wrangler deploy` — Deploy to Cloudflare
- `npx wrangler d1 execute exam-grader-db --remote --file=schema.sql` — Run migrations

## Two Modes

1. **AI Mode** (any AI key set): OCR extracts answers from scans, AI grades open-ended questions. Status flow: `pending → review → confirmed → graded`.
2. **Manual Mode** (no AI keys): Scans are discarded, answers entered manually, open-ended scored manually. Status flow: `pending → manual_entry → confirmed → graded`.

Detection: `GET /api/v1/config` returns `{ ai_enabled, ai_provider, ocr_enabled, ai_grading_enabled }`.

## Conventions

- IDs are hex-encoded random UUIDs (no dashes): `crypto.randomUUID().replace(/-/g, '')`
- D1 uses SQLite syntax — `TEXT` for UUIDs, `INTEGER` for booleans, `REAL` for decimals
- All endpoints under `/api/v1/` except `/api/v1/config` require Bearer auth
- Admin UI at `/admin` — static HTML, no build step
- Error format: `{ error: string, details?: any }`
- Scores: MC is count-based, open-ended is point-based, total_score is a percentage
