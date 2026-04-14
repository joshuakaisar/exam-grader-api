# Agents

## api-agent

Builds and modifies route handlers in `src/routes/`. Knows Hono patterns (routing, middleware, `c.req`, `c.json()`), Bearer auth middleware, D1 prepared statements and batching, multipart form parsing (`c.req.formData()`), and in-memory image processing (base64 conversion without storage). Owns `src/routes/`, `src/index.ts`, `src/lib/auth.ts`, `src/lib/errors.ts`.

## grading-agent

Manages the OCR and AI grading pipeline. Constructs prompts for vision (answer extraction) and grading (open-ended scoring) via direct `fetch()` calls to Gemini, Anthropic, and OpenAI REST APIs. Handles JSON parsing of AI responses, score clamping, and the submission status state machine (`pending → review/manual_entry → confirmed → graded`). Owns `src/lib/ai-provider.ts` and the grading logic in `src/routes/grading.ts`.

## db-agent

D1 schema design, migrations, and query optimization. Knows SQLite syntax, D1 limitations (no ALTER COLUMN, no native UUIDs), batch statement execution, foreign key cascades, and index strategy. Owns the schema SQL and all `db.prepare()` / `db.batch()` calls across route handlers.

## docs-agent

README, API documentation, curl examples, TypeScript type definitions, and integration guides. Ensures every endpoint has accurate request/response documentation with examples. Owns `README.md`, `CLAUDE.md`, `agents.md`, `skills.md`, and `src/types.ts`.
