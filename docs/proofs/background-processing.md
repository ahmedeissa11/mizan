# Background processing: mechanism and proof

Question: does a long batch depend on one HTTP request or on a serverless function's lifetime, and are
retries idempotent?

## Mechanism

- Upload (`POST /api/batches`) parses the file, inserts every row with `verdict = 'pending'` in one
  transaction, and returns the batch id immediately. No analysis runs in the upload request.
- The client (`components/ProcessingView.tsx`) then drives `POST /api/batches/:id/process` in a loop.
  Each call scores at most `CHUNK_SIZE = 400` pending rows (`runChunk`), writes their verdicts, and
  returns progress.
- There is no cursor in the client and none in the request. The queue is the rows themselves:
  `WHERE verdict = 'pending' ORDER BY idx LIMIT 400`. Progress lives in Postgres
  (`batch_rows.verdict`, `batches.processed_rows`), so any client can continue any batch and a lost
  response costs nothing.
- Batch-level checks and the summary run only when no row is pending.
- `maxDuration = 60` per request. The 20,000-row cap is about 50 requests, and no single request comes
  near the limit.

## Idempotency, and the defect this proof found

The old progress update was `processed_rows = processed_rows + <rows in this chunk>`. That is not
idempotent: a retried or overlapping request adds again, `processed_rows` can pass `total_rows`, and the
`processed >= total` test could finalize a batch while rows were still pending. The report and the
summary read `verdict <> 'pending'`, so rows left pending at finalization would drop out of the counts.

Now `processed_rows` is derived from the rows themselves (`count(*) FILTER (WHERE verdict <> 'pending')`)
and finalization waits for `pending = 0`. Replaying either statement is a no-op.

Measured on the same completed batch, replaying each statement once:

| statement replayed | processed_rows | total_rows |
| --- | --- | --- |
| old `processed_rows + 400` | 12,400 | 12,000 |
| new derived count | 12,000 | 12,000 |

## The run

`node scripts/proofs/background-processing.mjs --rows 12000` against a local production build
(`next start`) and the real Postgres. Raw log: `docs/proofs/background-processing.json`.

| measurement | value |
| --- | --- |
| rows uploaded | 12,000 |
| process requests | 30 |
| end-to-end time | 44.7 s |
| longest single request | 5,179 ms (the finalize call; other chunks ~0.8 s) |
| client aborts | 3 |
| final status | ready, 12,000 / 12,000 |
| rows in database | 12,000, distinct idx 12,000, pending 0 |
| verdicts | 9,600 pass + 2,400 fail = 12,000 |

What the run shows, in order:

- 3 requests were aborted by the client at 150 ms. Progress read back after each abort was 0, then 400,
  then 800: the server finished the chunk it was on, and the lost response cost nothing.
- 3 overlapping requests fired at once returned processed = 2000, 2000, 2000 (the same truth), not
  2000 / 2400 / 2800.
- Driving stopped for 2 s at 3,200 and a fresh client resumed from 3,200.
- The batch finished with every row scored exactly once and the counts adding up.

## What this does not prove

- The abort was a client-side disconnect, not a killed function. A hard kill mid-chunk is covered by the
  same property (unwritten rows stay pending and are re-scored by the next request), but I did not force
  that on the platform.
- The run used a local production server with the real database. The live deployment was not exercised
  for this item, because the free plan's daily deployment cap was exhausted at the time.
- Concurrency was three requests, not a stress test.
