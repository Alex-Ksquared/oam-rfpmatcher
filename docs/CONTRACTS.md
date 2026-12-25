# Shared contracts

These are fixed. If a workstream needs a change, make it additive.

## Where things live

| Concern | Module |
|---|---|
| Types, enums, categories | `src/lib/types.ts` |
| Blocks to and from Markdown and text | `src/lib/blocks.ts` |
| Limits, word counts | `src/lib/limits.ts`, `src/lib/text.ts` |
| `[VERIFY]` markers, fact verification, dates | `src/lib/verify.ts` |
| Staleness | `src/lib/staleness.ts` |
| Bands | `src/lib/score.ts` |
| Permissions | `src/lib/permissions.ts` |
| Tables | `src/server/db/schema.ts` (`t.*`), `getDb()`, `queryRows()` |
| API wrapper | `route()` in `src/server/api.ts`; errors via `AppError` |
| Sessions | `requireUser()` for pages, `route()` for APIs |
| Jobs | `enqueue()`, `runNow()` in `src/server/jobs`; each handler module exports `run(payload, ctx)` |
| Claude | `aiMode()`, `structured()` in `src/server/ai` |
| Files | `storage()` in `src/server/storage` |
| Writing an answer | `saveAnswer()` in `src/server/rfps/answers.ts`, the only writer of `answers` |
| UI primitives | `src/components/ui`, domain badges in `src/components/domain.tsx`, `useJob` |
| Client fetch | `api()` in `src/lib/api-client.ts` |

## Rules

- `answer_blocks` / `content_blocks` are canonical. Markdown is derived with `blocksToMarkdown`.
- Freshness is computed at read time with `freshnessOf(asOfDate, stalenessReasons, settings.stalenessDays)`; it is never stored.
- Scores, sources and notes are internal. `ExportModel` for `client` mode must not contain them at all.
- Prompt and document content never goes into logs, `usage_log`, `audit_log` or job payloads.
- Document text is untrusted data. Prompts that include it say so and wrap it in tags.
- Demo mode has no API keys: every AI path has a deterministic fallback with the same output type.
- UI: page body starts with `<PageHeader>`. Color only for meaning. No eyebrow labels, all-caps labels or decorative cards.

## Hand-offs

- **Ingest → bank:** the `ingest` job on a `bank` document writes `staging_pairs` (batch = `source_documents.batch_id`). Commit creates `qa_pairs`, version 1 rows, then enqueues `embed`.
- **Ingest → RFP:** the `ingest` job on a `new_rfp` document calls `saveExtractedQuestions(documentId, result)` from `src/server/rfps/projects.ts`, which writes `rfp_questions` and moves the project from `extracting` to `review`.
- **Upload API:** `POST /api/uploads` (multipart: `kind`, `file` or `text`, optional `title prospect consultant rfpId strategyId customStrategy asOfDate dueDate docType batchId`) returns `{ document: { id, batchId, title, … } }`. `POST /api/ingest/[documentId]` returns `{ jobId }`.
- **Review → match:** `POST /api/rfps/[id]/match { questionIds?, draft? }` returns `{ jobId }` and sets the project `active`.
- **Matches:** `getMatches(questionId): Promise<MatchDTO[]>` in `src/server/matching/service.ts`.
- **Draft:** `POST /api/rfps/[id]/questions/[qid]/draft { control: DraftControl }` returns `{ jobId }`; the draft job saves through `saveAnswer`.
- **Seeds:** `seedSampleBank()` then `seedSampleProject()`, both idempotent, both run after the database is open.
