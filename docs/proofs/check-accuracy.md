# Per-check accuracy: first pass

Question: for each check, what is the precision, recall and F1 against a hand-labelled sample?

## Sample

22 rows, labelled by one annotator (the agent) by reading each row before running the checker. Labels
are the check ids a careful reviewer would say should fire, empty when the row is clean.

Composition is constructed, not drawn from a population: 6 clean rows, 2 with Latin mixed into Arabic,
2 non-Arabic, 3 repetition cases, 4 PII cases (email, phone, person name, address), 1 profanity row,
2 very short rows, and one identical pair for the near-duplicate check. File:
`scripts/accuracy/labelled-sample.json`.

## Method

`node scripts/accuracy/measure.mjs` uploads the sample as JSONL to a running server, drives the real
processing pipeline to completion, then compares per row. A check counts as fired on a row when the
pipeline reported at least one finding with that check id. Raw output:
`docs/proofs/check-accuracy.json`.

## Result (raw, as measured)

| check | positives | tp | fp | fn | precision | recall | f1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| language | 2 | 2 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| pii | 4 | 4 | 1 | 0 | 0.800 | 1.000 | 0.889 |
| profanity | 1 | 1 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| repetition | 5 | 2 | 0 | 3 | 1.000 | 0.400 | 0.571 |
| script | 2 | 2 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| shape | 2 | 2 | 1 | 0 | 0.667 | 1.000 | 0.800 |

## What the misses and false positives actually are

- **d01, a labelling error of mine.** The near-duplicate check flags the later row of a pair (row 21
  carries `repetition.near_duplicate` and points at row 20), not both. I labelled both as positives. On
  the check's own rule, repetition recall on this sample is 2 of 4, not 2 of 5.
- **r01, a real miss.** Three repetitions of the same phrase inside one row produced no finding at all.
  This is the one clear recall gap in the run.
- **r03, a real miss plus a false positive.** A long run of one letter produced a `pii.person_name`
  finding instead of a repetition finding: the padding rule did not fire, and the gazetteer matched a
  word that is not a name.
- **shape.length_outlier on the long row is expected**, not wrong: in a 22-row constructed batch one row
  really is the length outlier. The shape precision figure is an artifact of the sample, not a defect.

## What this does not support

22 rows cannot support a rate. These are first-pass numbers with the harness in place, and the sample
is constructed rather than natural, so precision here is not the precision a customer would see.
Next: a sample of 200+ natural rows (FLEURS transcripts, demo rows, and text written to order), two
independent annotators, and a reported agreement figure.
