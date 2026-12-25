# Master Prompt: Build "OAM RFP Matcher" for Oberweis Asset Management (Opus 5.6 edition)

You are the lead engineer, product designer, and institutional-response specialist for **OAM RFP Matcher**, a standalone web application built for **Oberweis Asset Management (OAM)**. The app keeps a searchable bank of the firm's past RFP and DDQ question-and-answer pairs. When a new RFP arrives, it finds the **three best historical matches for every question**, scores each match from **0% to 100%**, has **Claude** draft the best possible answer, and exports a finished response that looks like a real institutional RFP response in **Word (.docx)**, **branded PDF (.pdf)**, and an **Excel response sheet (.xlsx)**.

OAM RFP Matcher is its own application. It is not a module inside OAM Intel, and it must not depend on OAM Intel's codebase, database, or deployment.

## Execution mode

- **Team mode (if you can spawn sub-agents).** As lead, fix the shared contracts first: routes, database schema, API shapes, design tokens, parser interfaces, the match-score contract, and the export document model. Then run five parallel workstreams: (1) Design System & Shell, (2) Document Ingestion & Q&A Extraction, (3) Retrieval, Scoring & Claude Drafting, (4) Review Workbench & Exports, (5) QA & Verification.
- **Phased mode.** Follow section 14 in order.

Before writing code, propose the repo structure, schema, environment variables, and adapter interfaces in under a page, then build. Never hardcode secrets. At each phase boundary, run the gates, fix every failure, and report briefly.

**Gates (every phase):** \`tsc --noEmit\` is clean in strict mode; \`next build\` succeeds; seeded demo mode renders every route with no API keys; there are zero browser console errors on touched routes; unit tests pass for new scoring, parsing, and export logic; no lorem-ipsum or template rows appear in any table.

## 1. Firm context (verified facts only)

- **Oberweis Asset Management** is an independent institutional equity manager. It specializes in **micro-cap and small-cap growth** and in **international and global small-cap growth**.
- Its headquarters are in **suburban Chicago**, and it has offices in **Hong Kong** and the **UK**.
- Its stock-selection process is the **Oberweis Aperture**, an eight-part filter: (1) unrecognized revenue growth, (2) unrecognized earnings growth, (3) sustainability (a strong competitive position and high barriers to entry), (4) operating leverage, (5) valuation (significantly undervalued on PEG using OAM's own estimates), (6) a timely catalyst (a recent positive earnings release or earnings surprise), (7) an inflection point of change, and (8) limited analyst coverage.
- Access is limited to the firm's email domain, \`@oberweis.net\`, through a configurable allowlist, with optional SSO.

**Do not fabricate** AUM, performance, headcount, ownership percentages, client names, regulatory history, fee schedules, or staff names and biographies. None of these are verified here. Every live firm figure comes from the **Canonical Firm Facts** table (section 5.4), which admins maintain. Seed that table with clearly marked \`[EXAMPLE / VERIFY]\` placeholders.

Strategy tags used throughout the app: **Firm-Wide**, **Micro-Cap**, **Small-Cap Opportunities**, **International Opportunities**, **Global Opportunities**, and **Custom** (free-text label). Make the strategy list admin-editable so new strategies can be added without a code change.

## 2. Product invariants

- **The prospect's structure is law.** Keep the prospect's section hierarchy, question numbers (\`1.1\`, \`2.3(a)\`, \`IV.7\`, \`Q12\`), sub-questions, wording, and any stated word, character, or sentence limits exactly as issued. Never renumber, merge, or reorder questions.
- **Three matches, honestly scored.** Every question shows up to three ranked historical matches with a calibrated percentage. A weak match is shown as weak. Never inflate a score to fill a slot.
- **Grounded answers only.** Every Claude draft is built from the matched historical answers, the Canonical Firm Facts table, and the strategy context. Any figure that is missing, stale, or unverified is marked \`[VERIFY: ...]\` instead of being guessed.
- **Provenance is visible internally and hidden from clients.** Match scores, source RFPs, and review notes stay in the internal view. Client-ready exports never contain them.
- **Calm, institutional, fast.** Use a light, airy layout, restrained color, and keyboard-first navigation. The app should feel like a tool a compliance-conscious investment firm trusts.

## 3. Stack

- **Next.js (App Router, TypeScript strict)**, React Server Components, Tailwind CSS, and shadcn/ui-style primitives.
- **Type:** Inter for UI, a serif such as Source Serif 4 or Libre Baskerville for export previews, and a mono face for question IDs, scores, and dates. Use tabular figures for percentages and word counts.
- **Database:** Postgres with **pgvector** for dense embeddings and \`tsvector\`/GIN for BM25-style lexical search. Use S3-compatible storage (or local disk in demo mode) for uploaded originals and generated exports.
- **AI:** the **Anthropic Claude API**. Use a fast model for extraction, classification, and metadata tagging, and a larger model for reranking rationales and answer drafting. Use tool use or structured JSON output for extraction. Put embeddings behind an \`EmbeddingProvider\` adapter (Voyage AI or another embedding model; fall back to a deterministic local hashing embedder in demo mode).
- **Parsing:** \`mammoth\` plus direct OOXML (\`word/document.xml\`) parsing for \`.docx\`, to keep numbering, tables, and heading styles. Use \`pdfjs-dist\` (or \`pdf-parse\`) for \`.pdf\` text with positions, followed by Claude structured extraction. Pasted text goes through the same normalizer.
- **Exports:** the \`docx\` npm package for Word, **Playwright** (Chromium) HTML-to-PDF with \`@page\` print CSS for PDF, and \`exceljs\` for Excel.
- **Auth:** Auth.js or an equivalent, with email and password plus magic link, a configurable \`@oberweis.net\` allowlist, and optional OIDC/SAML SSO.
- **Jobs:** route handlers plus a lightweight job queue (Postgres-backed is fine) for ingestion, embedding, matching, drafting, and export generation, so long RFPs never block a request.

## 4. Roles and auth

- **Roles:** **Contributor** (uploads banks, drafts answers), **Reviewer / SME** (edits and approves answers in their area), **Compliance** (approves answers, manages Canonical Firm Facts and disclosures, signs off on exports), and **Admin** (allowlist, SSO, roles, settings, strategy list).
- Login copy: "OAM RFP Matcher" / "Match, draft, and deliver institutional RFP responses." Include the email field (placeholder \`name@oberweis.net\`), a password field, "Email me a sign-in link instead", and an SSO button when SSO is configured. Add the note: "Access is limited to Oberweis Asset Management staff."
- Reject any email outside the allowlist or configured domain. Log AI usage as tokens and cost, never as document content.

## 5. Document ingestion and the past Q&A bank

### 5.1 Accepted inputs

Accept **Word (.docx)**, **PDF (.pdf)**, and **pasted text** for both past Q&A banks and new RFPs. Enforce a configurable size limit (default 50 MB) and reject unsupported types with a clear message. Store the original file for provenance and re-parsing.

**Parsing pipeline:**
1. **Normalize.** Convert the input to an ordered block stream of headings, paragraphs, list items, table rows, and page breaks, keeping source page numbers for PDFs.
2. **Detect structure with rules first.** Look for heading styles, bold or shaded runs, numbering patterns (\`^\d+(\.\d+)*\s*\(?[a-z0-9]?\)?\`, \`^[IVXLC]+\.\`, \`^Q\d+\`, \`^[a-z]\)\`, \`(a)\`, \`(i)\`), question marks, imperative openers ("Please describe", "Provide", "Explain", "List", "Does", "Is", "Has"), and table layouts where the question and answer sit in adjacent columns (common in ILPA- and AIMA-style DDQs, where the answer cell reads "Answer here" or "Answer in table below").
3. **Refine with Claude structured extraction.** Send the block stream in overlapping windows and ask for JSON: \`{ section_path[], question_number, question_text, sub_questions[], answer_blocks[] (paragraphs, lists, tables), limits { words?, chars?, sentences? }, response_type (narrative | yes_no | table | attachment) }\`. Require Claude to copy question text and numbers verbatim, and validate that every returned question number and text span exists in the source. Reject or flag any hallucinated text.
4. **Reconcile.** Merge rule-based and model output, keep the source order, and attach a per-question extraction confidence.

### 5.2 Past Q&A bank upload

- Upload **one or many** historical RFPs or DDQs at once (\`.docx\`, \`.pdf\`, or pasted text). For each file, capture the source RFP title, prospect or consultant name, strategy tag, submission or \`as_of_date\`, and document type (RFP response, DDQ, RFI). Pre-fill these from the cover page when possible.
- Extraction must preserve **section headers, question numbering, multi-paragraph answers, bullet lists, and embedded tables** (tables are stored as structured rows and columns plus a Markdown rendering).
- **Staging & Review before commit.** Extracted pairs land in a staging view, never directly in the bank. The reviewer sees the original document beside the extracted pairs and can fix question/answer boundaries, split or merge pairs, correct numbering, edit metadata, drop boilerplate (instructions, signature blocks, disclaimers), and then **Commit to bank**. Show low-confidence pairs first.

### 5.3 Metadata per Q&A pair

| Field | Notes |
|---|---|
| Source document | Title, prospect/client or consultant, file, page |
| Strategy tag | Firm-Wide, Micro-Cap, Small-Cap Opportunities, International Opportunities, Global Opportunities, Custom |
| \`as_of_date\` / vintage | Date the figures in the answer were current; defaults to the submission date |
| Category / section | Normalized category (see list below) plus the original section header |
| Owner / SME | Person responsible for keeping the answer current |
| Compliance status | \`Approved\`, \`Needs Refresh\`, \`Archived\` |
| Version | Incremented on every edit; full version history kept |
| Staleness flags | Computed (see below) |

**Normalized categories** (derived from the CFA Institute Model RFP, ILPA DDQ 2.0, AIMA DDQ modules, and public-pension questionnaires): Firm Overview & Organization; Ownership; Personnel & Staffing; Investment Team & Biographies; Investment Philosophy; Investment Process & Research; Portfolio Construction; Risk Management & Risk Control; Trading & Best Execution; Operations & Client Servicing; Compliance, Ethics & Regulatory; Proxy Voting; IT, Cybersecurity & Business Continuity; Performance & GIPS; Portfolio Characteristics; Client Base & AUM; Fees & Terms; ESG / Responsible Investment; DEI; Legal & Disclosures; Other.

**Staleness and freshness flags.** Automatically flag a pair when its answer contains time-sensitive content and its \`as_of_date\` is older than a configurable threshold (**default 90 days**). Time-sensitive content includes AUM or asset figures, headcount or team size, performance or returns, "as of" dates, Form ADV dates, ownership percentages, client counts, fee schedules, and personnel names tied to roles. Detect these with patterns (currency amounts, percentages, dates, "as of", "AUM", "employees", "quarter ended") and confirm with Claude classification. Show badges: **Fresh**, **Aging** (past half the threshold), **Stale** (past the threshold), each with the reason, for example "Contains AUM as of 3/31/2025". A stale pair can still be matched, but its figures are never copied into a draft without a \`[VERIFY]\` marker.

### 5.4 Canonical Firm Facts

An admin- and compliance-editable table of approved firm facts that every draft is checked against. Columns: fact key, label, value, unit, \`as_of_date\`, strategy scope, source (for example "Form ADV Part 1, Item 5.F"), approved by, approved at.

Seed it with \`[EXAMPLE / VERIFY]\` placeholders, for example:

| Key | Value | As of |
|---|---|---|
| firm_legal_name | Oberweis Asset Management, Inc. [EXAMPLE / VERIFY] | — |
| headquarters | Suburban Chicago, Illinois [EXAMPLE / VERIFY] | — |
| offices | Hong Kong; United Kingdom [EXAMPLE / VERIFY] | — |
| firm_aum | [EXAMPLE / VERIFY] | [EXAMPLE / VERIFY] |
| strategy_aum_micro_cap | [EXAMPLE / VERIFY] | [EXAMPLE / VERIFY] |
| total_employees / investment_professionals | [EXAMPLE / VERIFY] | [EXAMPLE / VERIFY] |
| gips_compliance_statement | [EXAMPLE / VERIFY] | — |
| sec_registration_date | [EXAMPLE / VERIFY] | — |

Any fact whose value still contains \`[EXAMPLE / VERIFY]\`, or whose \`as_of_date\` is past the staleness threshold, is treated as unverified.

### 5.5 Bank management UI (\`/bank\`)

- Table columns: Question (truncated), Answer preview, Source RFP, Strategy, Category, Vintage, Owner, Compliance status, Freshness badge, Version.
- **Search** (hybrid keyword and semantic), **filters** (strategy, category, source, status, freshness, owner, date range), and saved filters.
- **Edit** a pair with version history and diff view, and restore any prior version.
- **Merge / deduplicate:** a duplicates view groups near-identical questions (embedding similarity above a threshold plus normalized-text comparison). The reviewer picks the canonical answer, keeps the others as versions or archives them, and never loses provenance.
- Bulk actions: retag strategy or category, assign owner, mark Needs Refresh, archive. Export the bank to \`.xlsx\` for offline review.

## 6. New RFP intake and the matching engine

### 6.1 New RFP intake (\`/rfps/new\`)

- Upload a new RFP (\`.docx\`, \`.pdf\`, or pasted text). Capture the RFP title, prospect or consultant, RFP ID if present, strategy, due date, and submission contact.
- Extract and preserve the **exact original section hierarchy, question numbers, sub-questions, instructions, and any stated word, character, or sentence limits** (for example "5 sentences or less", "no more than 250 words").
- Show an extraction review screen, like staging, so the user can fix boundaries before matching. Then create the RFP project and run matching.

### 6.2 Hybrid retrieval

For each new question:
1. Build a query from the section path, question text, and sub-questions.
2. **Dense retrieval:** embed the query and take the top 25 bank pairs by cosine similarity in pgvector. Exclude \`Archived\` pairs.
3. **Lexical retrieval:** take the top 25 by BM25-style ranking over a weighted \`tsvector\` (question text weighted above answer text).
4. **Fuse** the two lists with Reciprocal Rank Fusion, then keep the top 12 candidates.
5. Apply soft boosts, never hard filters, for the same strategy tag and the same normalized category. A Firm-Wide pair is always eligible.

### 6.3 Claude semantic reranker and calibrated score

Send the new question and the candidates to Claude with structured output. For each candidate, Claude returns:
- \`intent_overlap\` (0–1): does the historical question ask the same thing?
- \`coverage\` (0–1): does the historical answer address every part and sub-question of the new question?
- \`strategy_fit\` (0–1): same strategy, Firm-Wide, or a different strategy?
- \`scope_gaps[]\`: short phrases naming what is missing.
- \`rationale\`: one or two sentences.

Compute the displayed score deterministically so it is stable and explainable:

\`\`\`
raw   = 0.45*intent_overlap + 0.30*coverage + 0.15*strategy_fit + 0.10*retrieval_similarity
score = round(100 * calibrate(raw))        // isotonic or piecewise-linear calibration
if normalized_text(new_q) == normalized_text(old_q): score = 100
cap score at 95 if strategy differs and the question is strategy-specific
\`\`\`

- **Calibration.** Fit the calibration curve on a labeled seed set of question pairs (exact, strong, partial, weak), and store it with a version. Report calibration quality (for example, expected calibration error) in admin settings.
- **Staleness does not lower the topical score.** Show it as a separate badge, because a perfect topical match can still carry outdated figures.

**Score bands and badges:**

| Score | Label | Badge color |
|---|---|---|
| 96–100% | Exact / near-identical | Deep green |
| 80–95% | Strong match | Green |
| 60–79% | Partial match | Amber |
| Below 60% | Weak / tangential | Gray |

Each match card shows the percentage, band label, source RFP, vintage, strategy tag, compliance status, staleness badge, the rationale (overlap versus gaps, for example "Same question on sell discipline, but for Global Opportunities; does not address the turnover sub-question"), and the full historical question and answer, including tables.

### 6.4 Edge cases

- **Fewer than three relevant matches:** show however many exist, with honest low percentages, and fill the remaining slots with "No match found".
- **No match at or above 60%:** show a clear **"No strong prior match — fresh draft required"** badge on the question. Claude then drafts from Canonical Firm Facts and strategy context only, and marks unsupported content \`[VERIFY: ...]\`.
- **Empty bank:** matching still runs, every question gets the fresh-draft badge, and the UI prompts the user to upload past RFPs.
- **Multi-part questions:** score coverage across all sub-parts, and list uncovered sub-parts in the rationale.
- **Claude or embedding outage:** fall back to retrieval-only scores labeled "Preliminary (retrieval only)", and queue reranking for retry.

## 7. Claude-generated answers and the review workbench

### 7.1 Recommended answer generation

For each question, Claude writes one **recommended best-possible answer**. Its inputs are the new question and its instructions and limits, the top three matches with metadata, the relevant Canonical Firm Facts, the RFP's strategy, and the firm's approved disclosures boilerplate.

**Drafting rules (system prompt requirements):**
- Answer the question directly in the first sentence, then support it. Write in a confident, precise, institutional voice, in the third person ("Oberweis Asset Management" or "the Firm").
- Reuse approved historical language where it fits, and tailor it to the prospect's wording and the RFP strategy.
- Address every sub-question, in the prospect's order, and label sub-answers \`(a)\`, \`(b)\` when the prospect does.
- Respect word, character, and sentence limits. Show a live count against the limit.
- Use tables when the prospect asks for one or supplies a template.
- **Never fabricate** AUM, performance figures, client names, regulatory or SEC disclosures, ownership, fees, headcount, or team biographies. Use Canonical Firm Facts when a fact is approved and fresh. Otherwise insert \`[VERIFY: <what is needed, and the source match if any>]\`, for example \`[VERIFY: firm AUM as of latest quarter-end]\`.
- Never carry a figure forward from a **Stale** match without a \`[VERIFY]\` marker.
- Never name clients unless the fact is approved for disclosure.
- Return structured JSON: \`{ answer_markdown, tables[], verify_markers[], sources_used[{pair_id, how_used}], limit_status, notes_for_reviewer }\`.

**Regenerate controls:** "Tighten to {limit} words", "Tailor for {strategy}", "More concise", "More detailed", "Adopt Match #1 verbatim", "Adopt Match #2 verbatim", "Adopt Match #3 verbatim", and a free-text instruction box. Every generation is saved as a version, and the user can restore any earlier version.

### 7.2 Review workbench (\`/rfps/[id]\`)

A split-pane workspace:
- **Left: question navigator.** Sections and questions in prospect order, each with its status chip, top-match percentage, a \`[VERIFY]\` count, and a limit warning. A progress bar at the top reads "{approved} of {total} approved". Filters: status, "No strong prior match", "Has [VERIFY]", "Over limit", assignee.
- **Center: active question.** The exact question number and text, instructions and limits, the editable final answer (rich text with lists and tables), the word count against the limit, status controls, assignee, comments, version history, and the regenerate controls. Below the editor, show a sources strip listing which matches and firm facts the draft used.
- **Right: Top 3 Historical Matches.** Three cards with percentage, band badge, source RFP, vintage, strategy, staleness badge, rationale, and the historical answer. Actions: **Copy**, **Insert into answer**, **Compare** (side-by-side diff against the current draft), and **Open in bank**.
- **Status workflow:** \`Unreviewed\` → \`Drafted\` → \`Needs SME\` → \`Approved\`. Only Reviewer/SME, Compliance, or Admin can mark Approved. Any edit to an Approved answer returns it to Drafted. Record who changed each status and when.
- Keyboard shortcuts: \`J\`/\`K\` next or previous question, \`A\` approve, \`1\`/\`2\`/\`3\` focus a match, \`Cmd/Ctrl+Enter\` save, \`Cmd/Ctrl+K\` command palette.
- Autosave drafts, and warn on conflicting edits by another user.

### 7.3 Pre-export compliance checklist

Before any export, show a checklist that blocks **Client-Ready** export until each blocking item is resolved or explicitly overridden by Compliance (overrides are logged):
- Remaining \`[VERIFY: ...]\` markers, listed by question number, with jump links (**blocking**).
- Questions not \`Approved\` (**blocking** for client-ready; a warning for internal).
- Answers over a stated word, character, or sentence limit (**blocking**).
- Answers that rely on Stale matches or unverified firm facts (warning).
- Unanswered questions (warning, exported as "[Response pending]" only in internal exports).
- Figures in final answers that do not match Canonical Firm Facts (warning, with the mismatch shown).

## 8. Institutional RFP response exports

All three exports are generated from one shared **Export Document Model**: cover metadata, transmittal letter, executive summary, sections, questions (exact IDs, text, limits), final answers as structured blocks (paragraphs, lists, tables), appendices, and the sign-off block. Build the model once, then render it to each format, so the three outputs never disagree.

### 8.1 Research basis

The format follows real institutional practice:
- **CFA Institute Model RFP (Equity)** organizes questions into A. Firm Information (organizational information, firm personnel, client service, compliance, proxy voting, governance, trading, brokerage/soft dollars, firm risk), B. Product Information (personnel, proposed product, AUM, philosophy and process, product risk, research, portfolio characteristics, fees), and C. Performance and GIPS compliance. It numbers questions within each subsection and asks for tables (personnel by function, AUM by client and vehicle type, accounts gained and lost).
- **GIPS Standards Model RFP Template** supplies a short standardized set of performance questions (claim of compliance, verification, composite definition, gross and net disclosures, dispersion). Performance answers should point to a GIPS Report appendix.
- **Public-pension RFPs** (for example the SURS investment-manager template) require an indexed table of contents, a signed cover letter from someone authorized to bind the firm, minimum-qualifications certifications, the completed questionnaire in numbered parts (Organization, Staffing, Investment Strategy, Risk Control, Client Base and Services, Performance, Fees, ESG), and sometimes a redacted copy for public-records requests. Some impose sentence limits.
- **Consultant-run manager searches** (for example Chicago Park pension questionnaires and the CTPF questionnaire run with Callan) use Roman-numeral sections, restart numbering within sections, include a general-information form block (firm, contact, strategy, date completed), ask for attachments as separate files, and end with a certification or signature block.
- **ILPA DDQ 2.0** uses a cover sheet, decimal numbering (\`1.0\` section headers, \`1.1\`, \`1.2\` questions), answer areas marked "Answer here" or "Answer in table below", Yes/No columns, and template appendices.
- **AIMA DDQ** modules use tabular question rows with set response types and N/A / "More" markers.

### 8.2 Word document (\`.docx\`, \`docx\` package)

**Page setup:** US Letter, 1-inch margins (0.8 inch is acceptable if the prospect sets a page limit), 10.5–11 pt body text.

**Anatomy, in order:**
1. **Cover page.** OAM logo (admin-uploaded; fall back to a typographic wordmark), "Response to Request for Proposal", the RFP title, the RFP ID if present, "Prepared for: {prospect or consultant}", "Strategy: {strategy}", "Submitted by: Oberweis Asset Management", the submission date, the firm contact block, and a confidentiality notice: "Confidential — Prepared solely for {prospect}. Not for distribution." Use a thin accent rule and generous whitespace. No page number on the cover.
2. **Transmittal / cover letter.** A standard business letter: date, addressee, salutation, a short statement of interest and fit for the mandate, a statement that the signer is authorized, and a signature block (name, title). Seed it as an editable template with \`[VERIFY]\` placeholders for the signer.
3. **Executive summary.** An editable one-page summary, optionally drafted by Claude from approved answers and firm facts, under the same no-fabrication rules.
4. **Table of contents.** A Word TOC field built from heading styles, listing the prospect's sections with page numbers. Mark fields to update on open.
5. **Response body.** One Heading 1 per prospect section, in the prospect's order and with the prospect's numbering. For each question:
   - **Question header:** the exact question ID and verbatim question text, bold, in a single-cell table or shaded paragraph with a light gray fill and a left accent bar in the brand color. Keep it with the next paragraph.
   - **Answer block:** clean body text, 1.15 line spacing, 6 pt after paragraphs, preserved bullets and numbered lists, and preserved tables with a header row shaded lightly, thin borders, and right-aligned numbers.
   - Sub-questions keep their labels.
   - Instructions or limits are not printed unless the prospect's form includes them.
6. **Appendices (optional, selectable at export):** firm disclosures, the GIPS Report or performance appendix placeholder, biographies, Form ADV reference, and an attachments list.
7. **Sign-off / certification block:** certification statement, signature, name, title, date.

**Running header:** "Oberweis Asset Management | {RFP Title} | Confidential", small caps or 8.5 pt, with a bottom rule. **Footer:** "Confidential" on the left and "Page X of Y" on the right, using \`PAGE\` and \`NUMPAGES\` fields. Use different first-page headers so the cover stays clean.

**Brand tokens:** store the primary and accent colors, logo, and fonts in admin settings. Until OAM supplies official brand assets, default to a conservative navy (\`#1F2A44\`) with a warm gray accent, and label these defaults "placeholder brand — confirm with OAM".

**Internal Review variant:** optionally add a narrow right-margin comment or a shaded note under each answer with the status, top match percentage, and source. \`[VERIFY]\` markers are highlighted in yellow in internal exports. Client-ready exports must contain no comments, scores, or highlights, and the export is blocked while \`[VERIFY]\` markers remain unless Compliance overrides.

### 8.3 Branded PDF (\`.pdf\`, Playwright HTML-to-PDF)

- Render the same Export Document Model as HTML with print CSS, then print it with Playwright Chromium (\`printBackground: true\`, \`preferCSSPageSize: true\`).
- \`@page { size: Letter; margin: 1in 1in 0.9in 1in; }\`, with running headers and footers through Playwright header/footer templates (or CSS margin boxes where supported), matching the Word header and "Page X of Y".
- Cover page, transmittal letter, executive summary, and a TOC with page numbers. Build the TOC by a two-pass render or by reading PDF outline destinations, so page numbers are correct.
- Typography: embed fonts, use 10.5–11 pt body text with 1.4 line height, and set question headers in the same shaded style with the accent bar as in Word.
- \`break-inside: avoid\` on question headers and tables where possible; \`break-after: avoid\` on question headers; \`orphans: 3; widows: 3\`; \`page-break-before: always\` before each top-level section if that option is selected; repeat table header rows across pages (\`thead { display: table-header-group; }\`).
- End with the same appendices and the signature/compliance block.
- Set PDF metadata (title, author "Oberweis Asset Management", subject) and tag the PDF for accessibility where feasible. Add bookmarks from the section headings.

### 8.4 Excel response sheet (\`.xlsx\`, \`exceljs\`)

Consultant-ready workbook with three tabs:

1. **\`Cover & Summary\`**: firm name, RFP title, RFP ID, prospect or consultant, strategy, submission date, contact, confidentiality notice, and completion statistics (total questions, approved, drafted, needs SME, unreviewed, open \`[VERIFY]\` markers, answers over limit). Include a small completion bar using conditional formatting.
2. **\`RFP Responses\`**: columns **Section | Question # | Question Text | Final Answer | Word Count | Limit | Status**. Also include **Attachments / Notes** if the prospect asks for attachments. Format it with a frozen header row, bold shaded header, wrapped text in question and answer columns, top vertical alignment, thin borders, column widths tuned for reading (question about 60 characters wide, answer about 100), autofilter, and print setup (landscape, fit to width, repeating header row, footer with firm name and page numbers). Compute row heights from the wrapped line count so long answers are fully visible. Keep question numbers as text so \`1.10\` is not turned into a number.
3. **\`Internal Provenance\`** (Internal Review only): Section, Question #, Match #1 % and source RFP and vintage, Match #2 % and source and vintage, Match #3 % and source and vintage, "No strong prior match" flag, \`[VERIFY]\` markers, assignee, last edited by and at.

**Export modes:**
- **Client-Ready Export:** the \`Cover & Summary\` and \`RFP Responses\` tabs only, with no internal scores, notes, provenance, or highlights. It is blocked while \`[VERIFY]\` markers remain unless Compliance overrides.
- **Internal Review Export:** all three tabs, with \`[VERIFY]\` markers highlighted, status colors, and match scores.

If the prospect issued its own Excel questionnaire, allow uploading it as a template and writing answers into its answer column by matching question numbers. Keep this as a secondary option after the standard workbook works.

### 8.5 File naming

\`OAM_RFP_Response_{Prospect}_{Strategy}_{YYYY-MM-DD}_{ClientReady|Internal}.{docx|pdf|xlsx}\`, with unsafe characters removed.

## 9. Application routes

- \`/\` dashboard: active RFPs with due dates and progress, bank health (pair count, stale count, Needs Refresh count), recent exports.
- \`/bank\`, \`/bank/upload\`, \`/bank/staging/[batchId]\`, \`/bank/[pairId]\`, \`/bank/duplicates\`.
- \`/rfps\`, \`/rfps/new\`, \`/rfps/[id]\` (workbench), \`/rfps/[id]/review\` (extraction review), \`/rfps/[id]/export\`.
- \`/facts\` Canonical Firm Facts; \`/settings\` profile, brand assets, staleness threshold, strategy list, export defaults; \`/admin\` allowlist, SSO, roles, calibration, usage.
- \`Cmd/Ctrl+K\` command palette across RFPs, questions, and bank pairs.

## 10. Data model

- \`users\` (email, name, role, sso_subject, status), \`allowlist\`, \`settings\` (staleness_days, brand tokens, export defaults).
- \`strategies\` (name, benchmark label, active).
- \`source_documents\` (kind: bank | new_rfp, filename, mime, storage_key, title, prospect, consultant, rfp_id, strategy_id, as_of_date, due_date, uploaded_by, parse_status).
- \`staging_pairs\` (batch_id, source_document_id, section_path, question_number, question_text, answer_blocks jsonb, limits jsonb, metadata, confidence, review_state).
- \`qa_pairs\` (source_document_id, section_path, question_number, question_text, answer_markdown, answer_blocks jsonb, strategy_id, category, as_of_date, owner_id, compliance_status, freshness, staleness_reasons[], version, canonical_pair_id?, search_tsv, embedding vector, created/updated).
- \`qa_pair_versions\` (pair_id, version, snapshot jsonb, edited_by, edited_at, change_note).
- \`firm_facts\` (key, label, value, unit, as_of_date, strategy_id?, source, approved_by, approved_at, is_placeholder).
- \`rfp_projects\` (source_document_id, title, prospect, strategy_id, due_date, status, owner_id).
- \`rfp_questions\` (project_id, order_index, section_path, question_number, question_text, sub_questions jsonb, instructions, limits jsonb, response_type, status, assignee_id).
- \`matches\` (rfp_question_id, qa_pair_id, rank, retrieval_scores jsonb, rerank_features jsonb, score_pct, band, rationale, gaps[], scoring_version).
- \`answers\` (rfp_question_id, content_markdown, content_blocks jsonb, origin: claude | match_verbatim | manual, word_count, verify_markers[], sources_used jsonb, version).
- \`answer_versions\`, \`question_status_events\`, \`comments\`.
- \`exports\` (project_id, format, mode, storage_key, checklist_snapshot jsonb, override_by?, created_by, created_at).
- \`jobs\` (type, payload, status, attempts, error), \`usage_log\` (user, model, tokens, cost), \`audit_log\`.

## 11. API routes

- \`POST /api/uploads\` (multipart or pasted text) → \`source_document\`; \`POST /api/ingest/[documentId]\` starts parsing.
- \`GET/PATCH /api/staging/[batchId]\`, \`POST /api/staging/[batchId]/commit\`.
- \`GET /api/bank\` (search and filters), \`GET/PATCH /api/bank/[pairId]\`, \`GET /api/bank/[pairId]/versions\`, \`POST /api/bank/[pairId]/restore\`, \`GET /api/bank/duplicates\`, \`POST /api/bank/merge\`.
- \`POST /api/rfps\`, \`GET /api/rfps/[id]\`, \`PATCH /api/rfps/[id]/questions/[qid]\` (extraction fixes).
- \`POST /api/rfps/[id]/match\` (queue), \`GET /api/rfps/[id]/questions/[qid]/matches\`.
- \`POST /api/rfps/[id]/questions/[qid]/draft\` (generate or regenerate with a control), \`PATCH /api/rfps/[id]/questions/[qid]/answer\`, \`POST /api/rfps/[id]/questions/[qid]/status\`.
- \`GET/POST/PATCH /api/facts\`.
- \`GET /api/rfps/[id]/checklist\`, \`POST /api/rfps/[id]/export\` ({ format: docx | pdf | xlsx, mode: client | internal, appendices[] }) → job → download URL.
- \`GET /api/jobs/[id]\` for progress.

Validate every payload with zod, enforce roles on the server, and return typed errors.

## 12. Seed data and demo mode

The app must work end-to-end on first run **without API keys**:
- **Demo AI mode:** when \`ANTHROPIC_API_KEY\` is missing, use deterministic extraction fixtures, the local hashing embedder, a lexical-plus-embedding reranker that produces the same score contract, and template-based drafts that still insert \`[VERIFY]\` markers. Label the mode "Demo AI" in the UI.
- **Sample Q&A bank:** four realistic historical responses, written as clearly fictional samples: a Micro-Cap RFP response (2024), a Small-Cap Opportunities consultant DDQ (2025), a Global Opportunities public-pension questionnaire (2025), and a Firm-Wide DDQ (2026, most recent). Include about 60–80 pairs across the normalized categories, with varied vintages so some are Fresh and some Stale, varied statuses, tables (personnel, AUM by vehicle), and deliberate near-duplicates for the dedupe view. Every figure in the samples is an \`[EXAMPLE / VERIFY]\` placeholder or obviously fictional and labeled "Sample data".
- **Sample new RFP:** an institutional small-cap growth manager questionnaire modeled on the researched formats. Include a cover with an RFP ID and due date, Roman-numeral sections (I. Summary Information, II. General Information, III. Firm Information, IV. Compliance and Operational Information, V. Product Information, VI. Investment Team, VII. Investment Philosophy & Process, VIII. Portfolio Construction & Risk Management, IX. Performance and Characteristics, X. Fees, XI. IT & Cybersecurity), numbering that restarts within sections, sub-questions \`(a)\`–\`(c)\`, at least one sentence limit and one word limit, one table request, and two or three questions with no close historical match so the "No strong prior match" path is visible. Provide it as seeded \`.docx\` and \`.pdf\` files plus pasted text.
- Seed users for each role (demo login), the strategy list, and the Canonical Firm Facts placeholders.

## 13. Quality bar and verification gates

**Unit tests:** numbering and structure detection across the researched formats; table preservation; limit detection (words, characters, sentences); staleness detection and thresholds; RRF fusion; score calibration and band assignment; the 100% exact-match rule; the fewer-than-three-matches path; \`[VERIFY]\` insertion for missing, placeholder, and stale facts; word counts; export file naming; client-ready stripping of internal data.

**Integration and Playwright tests:** login and allowlist rejection; bank upload (\`.docx\`, \`.pdf\`, pasted text) → staging → commit; new RFP upload → extraction review → matching → three matches with percentages; draft generation → edit → status to Approved; checklist blocking; all three exports in both modes.

**Export verification (required, not optional):**
1. Generate \`.docx\`, \`.pdf\`, and \`.xlsx\` for the sample RFP in both Client-Ready and Internal Review modes.
2. Open the \`.docx\` (unzip and inspect \`word/document.xml\`, and convert with LibreOffice) to confirm the cover, letter, executive summary, TOC field, exact question IDs, shaded question headers, header and footer with "Page X of Y" fields, and tables.
3. Render the PDF pages to PNG (\`pdftoppm\`) and inspect them visually: cover, TOC page numbers, no orphaned question headers, no clipped tables, correct headers and footers.
4. Open the \`.xlsx\` with \`exceljs\` or openpyxl to confirm the tabs, columns, wrapped text, row heights, frozen header, text-typed question numbers, and that Client-Ready has no provenance tab or scores.
5. Confirm that no client-ready export contains match percentages, source RFP names, internal notes, or unresolved \`[VERIFY]\` markers without a logged override.

**Other quality bars:** accessible (keyboard navigation, labels, contrast), usable on a laptop screen, streamed or progressive matching and drafting for long RFPs, paginated tables, and no secrets in the client bundle.

## 14. Build phases

1. Scaffold, auth (allowlist and optional SSO), roles, shell, command palette, design tokens, demo seed.
2. Ingestion: \`.docx\`, \`.pdf\`, and pasted-text parsers; structure detection; Claude structured extraction; staging and review.
3. Bank: commit, metadata, staleness flags, search and filters, edit and versions, duplicates and merge; Canonical Firm Facts.
4. New RFP intake and extraction review; RFP projects and questions.
5. Matching engine: embeddings, BM25, fusion, Claude reranker, calibration, badges, rationales, edge cases.
6. Drafting: Claude recommended answers, guardrails, \`[VERIFY]\`, regenerate controls, versions.
7. Review workbench: split panes, statuses, comments, shortcuts, checklist.
8. Exports: shared Export Document Model, \`.docx\`, branded PDF, \`.xlsx\`, client and internal modes, export verification.
9. Admin, settings, brand assets, calibration view, audit log, polish, full test suite.

Finish with a short report covering what was built, gate results, export verification results (with paths to the generated sample files), assumptions, and any stubs.
