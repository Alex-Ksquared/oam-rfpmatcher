# OAM RFP Matcher

Match, draft, and deliver institutional RFP responses. The app keeps a searchable bank of past RFP and DDQ answers, finds the three best historical matches for every question in a new RFP, drafts an answer from them, and exports the finished response to Word, PDF and Excel.

## Run the demo

Needs Node 22 or later. No database or API keys are required.

```
npm install
npm run dev
```

Open http://localhost:3000 and choose a demo role. The first start creates an embedded database in `.data/` with a fictional 74-pair bank and a 46-question sample RFP. `npm run db:reset` starts over.

PDF export needs Chromium: run `npx playwright-core install chromium` once, or set `CHROMIUM_PATH` to an installed Chrome.

Without `ANTHROPIC_API_KEY` the app runs in **Demo AI** mode: matching, scoring and drafting use deterministic local logic with the same outputs. Put a key in `.env` to use Claude.

## Run it for real

1. Copy `.env.example` to `.env` and fill it in. At minimum: `DATABASE_URL` (Postgres with pgvector), `APP_URL`, `BOOTSTRAP_ADMIN_EMAIL`, and one way to sign in (`SMTP_URL`, the `OIDC_*` values, or `BOOTSTRAP_ADMIN_PASSWORD`).
2. `npm run build && npm start`, or set `POSTGRES_PASSWORD` in `.env` and run `docker compose up --build`.
3. As Admin or Compliance, replace every `[EXAMPLE / VERIFY]` value in **Firm facts**, then approve it. Until then drafts carry `[VERIFY]` markers instead of figures.
4. In **Settings**, add the official brand colors and logo, the contact block and the export defaults.

`DEMO_MODE` is off in production unless set, so no demo accounts or sample data are created. The job worker runs inside the web process, so host the app on a long-running server or container, not on serverless functions.

## Checks

```
npm run typecheck
npm test
npm run build && npm run test:e2e
```

## How it fits together

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): structure, environment variables, adapters
- [docs/CONTRACTS.md](docs/CONTRACTS.md): shared modules and rules
- [docs/MASTER_PROMPT.md](docs/MASTER_PROMPT.md): the product specification
