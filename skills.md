# Skills

## add-endpoint

Add a new API endpoint to the service.

1. Define request/response types in `src/types.ts`
2. Create or update the route handler in `src/routes/`
3. Add Bearer auth (all `/api/v1/*` routes except config)
4. Validate request body/params, return 400 on bad input
5. Query D1 using prepared statements with parameter binding
6. Return consistent JSON format with appropriate status code
7. Mount the route in `src/index.ts` if it's a new route file
8. Update `README.md` with method, path, description, curl example, and response JSON

## add-db-table

Add a new table to the D1 database.

1. Write the `CREATE TABLE` statement using SQLite-compatible types (TEXT for IDs, INTEGER for booleans, REAL for decimals)
2. Use `lower(hex(randomblob(16)))` as the default ID generator or generate in app code
3. Add appropriate indexes for foreign keys and query patterns
4. Run via `npx wrangler d1 execute exam-grader-db --remote --command="<SQL>"`
5. Add corresponding TypeScript interface in `src/types.ts`
6. Update `CLAUDE.md` if the schema change is significant

## update-grading-prompt

Modify the AI prompts used for OCR extraction or grading.

1. Open `src/lib/ai-provider.ts`
2. Edit `buildExtractionPrompt()` for OCR changes or `buildGradingPrompt()` for grading changes
3. Ensure the prompt still requests JSON-only output (no markdown fences)
4. Test with Gemini first (free tier), then verify with other providers
5. Check that `parseJSON()` still handles the expected response format
6. Test edge cases: blank answers, illegible handwriting prompts, partial answers

## add-ai-provider

Add a new AI provider to the abstraction layer.

1. Create a new class implementing the `AIProvider` interface in `src/lib/ai-provider.ts`
2. Implement `extractAnswersFromScan()` using the provider's vision API via `fetch()`
3. Implement `gradeOpenEndedAnswer()` using the provider's text API via `fetch()`
4. Add the provider's API key env var to the `Env` interface in `src/types.ts`
5. Add a case to `getAIProvider()` switch statement
6. Update the config endpoint in `src/routes/config.ts` to detect the new key
7. Update `README.md` with the new provider's setup instructions
8. Update `CLAUDE.md` and `wrangler.toml` if new bindings are needed

## test-api-flow

End-to-end test of the full grading pipeline using curl.

1. Check mode: `curl /api/v1/config`
2. Create exam: `curl -X POST /api/v1/exams -d '{...}'` — note the exam ID
3. Upload scan: `curl -X POST /api/v1/exams/:id/submissions -F scan=@file.jpg` — note submission ID
4. Review answers: `curl /api/v1/submissions/:id` — check extracted answers
5. Confirm: `curl -X PUT /api/v1/submissions/:id/answers -d '{...}'`
6. Grade: `curl -X POST /api/v1/submissions/:id/grade`
7. View results: `curl /api/v1/submissions/:id/results`
8. View report: `curl /api/v1/exams/:id/report`
9. Clean up: `curl -X DELETE /api/v1/exams/:id`

## deploy

Deploy the service to Cloudflare.

1. Ensure `wrangler.toml` has the correct `database_id`
2. Run `npx wrangler deploy`
3. Verify secrets are set: `npx wrangler secret list`
4. Smoke test: `curl https://your-worker.workers.dev/api/v1/config`
5. Verify admin UI loads: open `https://your-worker.workers.dev/admin`
6. Run a quick test-api-flow against the deployed URL
