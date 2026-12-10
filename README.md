# ميزان — Arabic Dataset Quality Intelligence Platform

A tool that takes a batch of Arabic data (text rows, or audio files with their transcripts) and returns a measured
quality report: a score and a pass/fail verdict per row, the exact reasons behind each verdict, and a batch summary
with the top failure reasons and sample rows.

Every check is deterministic. There is no LLM and no paid API anywhere in the pipeline, so the same batch always
produces the same numbers, and every deduction can be explained to the person who collected the data.

Live: https://mizan-arabic-data-quality.vercel.app

## What it does

**Input**

- CSV or JSONL with a text column (`text`, `transcript`, `content`, `sentence`, `النص`, `الجملة`, `نص`). Up to 20,000 rows.
- Audio files (WAV 16-bit PCM, MP3, OGG/Opus, FLAC, or M4A) with a transcript per file. Up to 30 files per batch.

**Per row checks** (`lib/checks/`)

| Check | What it measures |
| --- | --- |
| `script` | Broken UTF-8 (U+FFFD), invisible characters, tatweel, heavy diacritics, Latin/Cyrillic letters inside Arabic words |
| `language` | Arabic ratio, and an Egyptian / Gulf / Levantine / MSA lean with a confidence, shown as a heuristic |
| `repetition` | Repeated 3-grams inside a row, repeated sentences (copy-paste padding), near-duplicate rows in the batch |
| `shape` | Row length against the batch distribution (MAD based), very short rows |
| `audio` | Duration, silence ratio, characters per second, and transcript/audio disagreement |
| `pii` | Email, phone, national ID, card (Luhn), IBAN, probable person names, probable street addresses |
| `profanity` | Explicit terms (major) and mild insults (minor), across Egyptian, Gulf, Levantine and MSA vocabulary |

**Batch level**

- Near duplicates: shingle index over the whole batch (a row is compared only against rows that share shingles).
- Length outliers: z score against the batch median/MAD, only when the batch has at least 5 rows.
- Summary: pass rate, average and median score, top 10 reasons with counts and sample row numbers, per-check counts,
  length distribution, dialect mix, and audio coverage.

**Output**

- Report page per batch: summary cards, top reasons with sample rows, per-check distribution, then the rows
  themselves, 25 at a time, filterable by verdict (all / failing / passing) and by check code.
- CSV and JSON export of the full result, plus a `scope=fail` CSV that contains only the failing rows.
- Methodology page that states what each check measures and where it stops.

## Measured quality

The engine is measured against a hand-written answer key, not against its own output: 205 Arabic rows in eight
categories (clean MSA, dialect, repetition, length, PII, profanity, mixed script, edge cases), each with the findings
it should produce, written before any run. The full dataset, the scorer and the run history are in
[`benchmark/v1/`](benchmark/v1/), and [`benchmark/v1/STATE.md`](benchmark/v1/STATE.md) records every round.

Last run on the live site (one run, same 205 rows, batch deleted afterwards):

| Measure | Result |
| --- | --- |
| Verdict agreement (pass / review / fail) | 98.4% (187/190 scored rows; 15 rows are marked ambiguous) |
| Score agreement | 96.8% |
| Exact finding-code agreement | 95.3% |
| Dialect accuracy | 83.0% (132/159 clear rows) |
| False positives / false negatives | 9 / 2 |

Per check, on that run: `script` precision 0.93 and recall 1.0, `language` 1.0/1.0, `repetition` 0.90/1.0,
`shape` 1.0/1.0, `pii` 0.85/1.0, `profanity` 1.0/1.0. Recall is 1.0 across the board: nothing that the answer key
calls a real problem was missed. The remaining error is over-flagging.

These are single-run figures, not averages. Two rows in the answer key are labelled differently from the engine on
purpose and are documented rather than tuned away.

## Tests

```bash
npm test        # 274 tests in 33 files: the check engine, scoring, tokens, pagination, auth throttle, email providers
npx tsc --noEmit
npm run build
```

## Scoring

`score = 100 - sum(points)` where points come from the severity of each finding:
`critical = 40`, `major = 15`, `minor = 6`, `info = 0`. A row fails when it has any critical or major finding, or
when its score drops below 70.

## Running locally

```bash
npm install
cp .env.example .env.local      # or write DATABASE_URL yourself
npm run dev                     # http://localhost:3000
npm test                        # 274 tests: checks, scoring, tokens, pagination, login throttle, email providers
npm run build && npm start
```

`DATABASE_URL` must point at a Postgres database (Neon free tier works). The schema is created on first request by
`ensureSchema()` in `lib/db.ts`.

## Accounts

Email + password, no third-party auth service. Failed sign-ins are throttled: 8 failures per account and per IP in a 15 minute window, then HTTP 429 with `Retry-After` (counters are hashed and stored in Postgres). Passwords are hashed with scrypt, sessions live in Postgres and the
browser holds an HttpOnly cookie. A signed-in upload is owned by the account and shows up in `/account` from any
device. Anonymous uploads still work and keep their history in the browser only.

**Email verification and password reset are built but switched off on the live deployment.** The routes
(`/verify`, `/forgot`, `/reset`, `/api/auth/verify|resend-verification|forgot|reset`), the `email_tokens` table and
its single-use/expiry rules all exist and are covered by tests, and they turn on when `BREVO_API_KEY` is set. They are
off because no transactional sender is configured: signing up for one needed a phone check that did not go through.
With them off, the login page says so, the "forgot password" link is hidden, and **the only way to recover an account
is to change the password from a signed-in session** (`/account`). If that password is lost and every session has
expired, the account cannot be recovered. Email addresses are stored but never verified.

## API

API keys are created in `/account` (shown once, only the SHA-256 hash is stored), and are sent as
`Authorization: Bearer mz_live_...`. Rate limit: 60 requests per minute per key, counted in Postgres.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/v1/batches` | Create a batch from `{ name, rows: [...] }`. Returns 202 with the id. |
| `GET /api/v1/batches/:id` | Status, progress and the report when ready. Read only. |
| `POST /api/v1/batches/:id/process` | Advance a processing batch by one chunk. Repeat until `status` is `ready` or `failed`. |
| `GET /api/v1/batches/:id/export?format=csv\|json` | Full per-row export. |
| `GET /api/v1/batches` | Last 50 batches on the account. |

Full documentation with copy-paste examples is at `/docs`. The API is text-only for now; the audio path is in the web
UI.

## How big batches are processed

A text batch is created as `processing` with every row stored in `batch_rows`, then processed in chunks of 400 rows
(`CHUNK_SIZE` in `lib/repo.ts`) through `POST /api/batches/:id/process`. The report page drives that loop and shows a
progress bar, so a 20,000 row batch never sits inside one serverless request. When the last chunk is done,
`finalizeBatch()` runs the batch-level checks over every row, recomputes scores, and writes the summary.

## Environment variables

| Variable | Needed for | Notes |
| --- | --- | --- |
| `DATABASE_URL` | everything | Postgres connection string; schema is created on first request. |
| `BREVO_API_KEY` | email verification + password reset | When unset, those flows stay off and the UI says so. |
| `MAIL_FROM`, `MAIL_FROM_NAME` | same | Verified sender address and display name. |
| `APP_URL` | same | Base URL used inside emailed links. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Unset on the live site; the routes are inert without them. |

## Layout

```
app/                 pages (home, /login, /account, /batches/[id], /methodology, /docs, /transcribe, /measurement) and API routes
components/          client components (progress view, API keys, score ring)
lib/checks/          the check engine: text, dialect, repetition, pii, entities, audio, shape, score
lib/db.ts            pool + idempotent schema
lib/repo.ts          batch persistence, chunked runner, finalize
lib/auth.ts          scrypt passwords, sessions
lib/email.ts         transactional email through Brevo, off unless BREVO_API_KEY is set
lib/emailTokens.ts   single-use, expiring verify/reset tokens
lib/paging.ts        report pagination and filter parsing
lib/apikeys.ts       API keys + rate limiting
lib/loginThrottle.ts failed-login throttle
lib/asr.ts           in-browser Whisper transcription (the batch speech check and /transcribe)
lib/speech.ts        the speech-vs-transcript comparison and its published bands
lib/csv.ts           CSV/JSONL parsing and CSV output
tests/               unit tests for the check engine
```

## Speech recognition measurement

The ASR numbers on `/methodology` come from 40 FLEURS `ar_eg` test clips. The references, the per-clip scores and the
scripts that reproduce them live in `scripts/asr-measurement/`:

- `DATA_CARD.md` - corpus, licence (CC BY 4.0, checked against the dataset card), and what is and is not in git.
- `results.csv` - WER/CER per model with the environment and the date; generated by `build-results.mjs`.
- `fetch-clips.mjs` - downloads the corpus audio. The audio itself is not in this repository.
- `PLAN.md` - the plan, the findings, and the exact reproduce commands.

Published page: `/measurement/fleurs-ar-eg/`.

## Known limits

- MP3, OGG (Opus) and FLAC are decoded to PCM (WASM) so silence is measured; M4A/AAC has no free decoder bundled, so only its container duration is read.
- The audio check transcribes the file in the browser (Whisper, WASM, free, no API) and compares that transcript with the uploaded one by word and character error rate. It is a mismatch detector, not a grading of transcription quality: the model itself scores 30.5% word error on the 40 measured clips, so the bands are wide (match under 50%/25%, mismatch above 85%/60%) and everything in between is reported as review, never as a pass or a fail. Rows where the comparison did not run say so. Length and silence are still measured on the server.
- Person names and addresses are found by gazetteer and structural rules, not by a trained NER model, so they both
  over- and under-fire. Names are a minor finding, addresses a major one.
- The profanity lexicon is explicit and dialect tagged, but coverage is partial.
- Dialect is a marker count: rows shorter than four words return `unknown` on purpose.
- Caps: 20,000 text rows, 30 audio files, 5,000 characters per row (API), 5 live API keys per account.
- Email verification and password reset exist in code but are disabled on the live site (no transactional sender);
  password change while signed in is the only recovery path.
- The report is paginated at 25 rows per page; there is no full-text search inside a batch yet.

## Licence

MIT, see [LICENSE](LICENSE).
