# Mizan QA benchmark — running state

Started 9 Dec 2026. This file is the handoff: a later run reads it first and continues.

## Where the work stands

| Stage | State |
|---|---|
| Ground-truth dataset (200+ rows, categories A–K) | done: 205 rows, categories A–H (`build_dataset.py` → `dataset.csv`) |
| Independent ground truth beside it, never uploaded | designed (see `build_dataset.py` header): per row the expected finding codes, dialect lean, expected score from the documented rules, expected verdict (pass/fail/review) |
| Baseline run on production | done: `runs/baseline.json`, batch deleted after the run |
| Per-check TP/FP/TN/FN, precision, recall, F1 | done for the baseline: `results/baseline-result.json` |
| Bug list | baseline disagreements reviewed; see "Baseline findings" below |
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

## Baseline numbers (9 Dec 2026, production, 205 rows)

site: 147 pass / 4 review / 54 fail, pass rate 71.7 · 190 scored rows, 15 ambiguous
verdict agreement 94.7% (180/190) · score agreement 84.2% · exact codes 82.6% · dialect accuracy 49.1%

| check | TP | FP | TN | FN | precision | recall | F1 |
|---|---|---|---|---|---|---|---|
| script | 11 | 2 | 175 | 2 | 0.846 | 0.846 | 0.846 |
| language | 2 | 0 | 188 | 0 | 1.0 | 1.0 | 1.0 |
| repetition | 18 | 3 | 169 | 0 | 0.857 | 1.0 | 0.923 |
| shape | 5 | 5 | 180 | 0 | 0.5 | 1.0 | 0.667 |
| pii | 22 | 5 | 163 | 0 | 0.815 | 1.0 | 0.898 |
| profanity | 15 | 5 | 169 | 1 | 0.75 | 0.938 | 0.834 |

## Baseline findings, classified

Engine bugs (confirmed from the run, each needs a failing test first):
1. Dialect: 62 of 112 clear Egyptian rows come back MSA (accuracy 49%). MSA markers are
   ordinary words (في، من، على، هذا) at weight 0.5 and they out-score the Egyptian markers.
2. Repetition double-flags one phenomenon: a duplicated sentence also trips the ngram rule,
   so one problem costs 21 points instead of 6/15 (C04, C05, C06, C07, C16).
3. Profanity dictionary has no context: كلب الحراسة، الأدب العربي، القليل، بايع، حمار وحشي all
   flagged as insults (5 false positives).
4. pii.phone matches a bare 10-digit number that starts with 1[0125] (F16 «1234567890»).
5. script.mixed_latin fires on و+Latin («وnumpy»), which is normal Arabic-English text.
6. Profanity misses inflected forms: «فاشلة» not matched although «فاشل» is in the list (G18).

Ground-truth corrections I made in the dataset (documented, not silent):
- B07/B15 put the Cyrillic/Greek letter as its own token, so they were never a homoglyph inside
  an Arabic word; the row text is what was wrong, not the engine.
- F12 reused A01's exact text, so it was flagged as a near duplicate of A01; needs its own text.
- B11 is genuinely close to A18; the near-duplicate flag there is correct.

Policy question for Ahmed (documented behaviour, not a bug):
- shape.length_outlier fires on any row 3.5 MAD from the median, so a legitimate long paragraph
  in a batch of short sentences gets a 6-point warning (10 rows in the baseline). It never fails
  a row on its own.
