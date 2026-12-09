# Mizan QA benchmark — running state

Started 9 Dec 2026. This file is the handoff: a later run reads it first and continues.

## Where the work stands

| Stage | State |
|---|---|
| Ground-truth dataset (200+ rows, categories A–K) | in progress: `build_dataset.py` has category A (30 rows); B–H still to write |
| Independent ground truth beside it, never uploaded | designed (see `build_dataset.py` header): per row the expected finding codes, dialect lean, expected score from the documented rules, expected verdict (pass/fail/review) |
| Baseline run on production | not started |
| Per-check TP/FP/TN/FN, precision, recall, F1 | not started (`score_run.py` to write) |
| Bug list | not started |
| Fixes + regression tests | not started |
| Final Arabic report | not started |

## Rules that came from Ahmed and are not negotiable

- Ground truth is written before the run, from the documented rules and Arabic judgement, never from Mizan's own output.
- Never change thresholds or expected answers to make the numbers look better. A lower pass rate is acceptable.
- No real people's personal information; synthetic numbers only.
- Use the site the way a user does: upload through the normal interface, process through the normal controls.
- Do not use undocumented internal APIs to simulate user behaviour.
- Every number in the final report must trace to a command that was actually run.

## Practical notes for the next run

- Upload with a persistent cookie jar (`/tmp/qa_cj.txt`), otherwise the anonymous batch cannot be
  deleted afterwards (four orphan batches are already sitting in production from smoke tests).
- The API path for the harness: `POST /api/batches` (multipart, `kind=text`, `file=@csv`), then
  `POST /api/batches/<id>/process` until `status=ready`, then `GET /api/batches/<id>` for the rows.
  The verification stage (`/verify`) is only for the screen and is not needed here.
- Dataset CSV must have a `text` column (the parser also accepts `content`, `transcript`, `sentence`, `النص`).
- Expected verdicts have three values now: pass, fail, review (a one-word row in sentence mode).
- `shape.length_outlier` depends on the whole batch, so batch-level checks are evaluated on their own
  small batches, not on the main 200-row file.
- Audio checks (WAV/MP3) are not covered by the 200-row text dataset; they need their own small files
  and are reported as unverified until then.
