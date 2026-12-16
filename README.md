# ميزان — Arabic Dataset Quality Intelligence Platform


A tool that takes a batch of Arabic text and returns a measured quality report: a score and a verdict per row, the
exact reasons behind each verdict, and a batch summary with the top failure reasons and sample rows.


Every check is deterministic. There is no LLM and no paid API anywhere in the pipeline, so the same batch always
produces the same numbers, and every deduction can be explained to the person who collected the data.


Live: https://mizan.blackx.workers.dev


## What it does


**Input**


- CSV or JSONL with a text column (`text`, `transcript`, `content`, `sentence`, `النص`, `الجملة`, `نص`). Up to 20,000 rows.
- A plain text file, one row per line. Text only: there is no audio path anywhere in the product.


**Per row checks** (`lib/checks/`)


| Check | What it measures |
| --- | --- |
| `script` | Broken UTF-8 (U+FFFD), invisible characters, tatweel, heavy diacritics, Latin/Cyrillic letters inside Arabic words |
| `language` | Arabic ratio, and an Egyptian / Gulf / Levantine / MSA lean with a confidence, shown as a heuristic |
| `repetition` | Repeated 3-grams inside a row, repeated sentences (copy-paste padding), near-duplicate rows in the batch |
| `shape` | Row length against the batch distribution (MAD based), very short rows |
| `pii` | Email, phone, national ID, card (Luhn), IBAN, probable person names, probable street addresses |
| `profanity` | Explicit terms (major) and mild insults (minor), across Egyptian, Gulf, Levantine and MSA vocabulary |


**Batch level**


- Near duplicates: shingle index over the whole batch (a row is compared only against rows that share shingles).
- Length outliers: z score against the batch median/MAD, only when the batch has at least 5 rows.
- Summary: pass rate, average and median score, top 10 reasons with counts and sample row numbers, per-check counts,
  length distribution, and dialect mix.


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

## Deploy (Cloudflare Workers)

The live site runs as the Worker `mizan` on Cloudflare Workers, built with
[`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare). The Worker needs one secret,
`DATABASE_URL` (the Neon connection string); it is set in the Cloudflare dashboard, never in this repo.

```bash
npm ci
npx wrangler login          # once per machine
npm run deploy              # builds .open-next/worker.js and uploads it as "mizan"
```

`wrangler.jsonc` holds the Worker name, the compatibility date and flags (`nodejs_compat`), the
static-asset binding, and `keep_vars: true` so a deploy never drops the dashboard secrets.
`npm run deploy` uses `--dangerouslyUseUnsupportedNextVersion` because this app is pinned to a Next.js
release that the OpenNext CLI no longer considers supported; it builds and runs correctly.

Deploys can also come from the dashboard (Workers → mizan → Deployments → rollback) if a release needs
reverting.
