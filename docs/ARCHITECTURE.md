# OAM RFP Matcher: architecture proposal

One Next.js app (App Router, TypeScript strict) with an in-process job worker. It has no dependency on OAM Intel.

## Repo structure

```
src/app/(auth)/login            sign-in
src/app/(app)/…                 dashboard, bank, rfps, facts, settings, admin
src/app/api/…                   route handlers (zod-validated, role-checked, typed errors)
src/components/ui, …            primitives; feature components sit in named folders
src/lib/                        pure shared code: types, blocks, limits, bands, text
src/server/db                   Drizzle schema, client, migrations
src/server/{auth,jobs,storage,ai,ingest,bank,matching,drafting,rfps,export,seed}
tests/unit, tests/e2e           Vitest, Playwright
```

## Database

Postgres + pgvector. With no `DATABASE_URL`, the app runs on **PGlite** (Postgres compiled to WASM, with pgvector) in `.data/`, so demo mode uses the same schema and SQL with nothing to install. Tables follow section 10 of the spec, plus `sessions`, `login_tokens`, `calibrations` and `saved_filters`.

## Environment variables (all optional in demo mode)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres with pgvector; unset uses PGlite |
| `APP_URL`, `DATA_DIR` | Public URL for links; local data folder |
| `DEMO_MODE` | Demo logins and sample data; on by default only outside production |
| `ANTHROPIC_API_KEY`, `CLAUDE_FAST_MODEL`, `CLAUDE_DRAFT_MODEL` | Live AI; unset uses Demo AI |
| `VOYAGE_API_KEY`, `VOYAGE_MODEL` | Live embeddings; unset uses the local hashing embedder |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Object storage; unset uses local disk |
| `SMTP_URL`, `MAIL_FROM` | Magic-link email |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Optional SSO |
| `ALLOWED_EMAIL_DOMAINS`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | Access; default domain `oberweis.net` |
| `CHROMIUM_PATH` | Browser used for PDF rendering |

## Adapter interfaces

- `EmbeddingProvider { id, dim: 1024, embed(texts, kind) }`: Voyage or local hashing
- `AiProvider { mode, structured(request) }`: Claude structured output, or Demo AI. Every call logs tokens and cost only, never content
- `StorageProvider { put, get, delete }`: S3 or disk
- `DocumentParser(bytes) → SourceBlock[]`: .docx, .pdf and pasted text share one normalized block stream
- `Reranker(question, candidates) → features`: one deterministic scoring function turns features into the displayed percentage
- `ExportModel → docx | pdf | xlsx`: one model; client-ready stripping happens in the model, before any renderer sees it

## Order of work

Contracts and shell first, then ingestion and bank, matching and drafting, workbench and exports, and finally QA with export verification.
