# Independent ASR measurement: plan and status

Set: FLEURS `ar_eg` test (independent Arabic corpus). 40 clips listed with their references and
per-clip scores at `/measurement/fleurs-ar-eg/`, 291.3 seconds, 509 reference words, chosen
deterministically (first 40 clips between 4 and 9 seconds by file id, `selection40.json`).
References in `references40.tsv` (and `selection40.json`). Scoring: `lib/wer.ts` (WER + CER, one
stated normalisation).

The audio is not in this repository by the owner's decision; `fetch-clips.mjs` downloads it from
the corpus. Provenance and licence: `DATA_CARD.md`.

Settings match the product worker (`lib/asr.worker.ts`): language `ar`, task `transcribe`,
chunk_length_s 30, transformers.js 4.3.2.

| model | clips | WER | CER | where |
| --- | --- | --- | --- | --- |
| whisper-small (q8) | 40 | 30.5% | 10.1% | Node, `results-small40.json` |
| whisper-base (q8) | 40 | 84.3% | 38.1% | Node, `results-base40.json` |
| whisper-large-v3-turbo (q4) | 12 | 12.4% | 4.2% | cloud browser, `results-turbo12.json` |
| whisper-large-v3-turbo (q8, shipped) | — | not measured | not measured | OOM in the 2 GB sandbox; crashes the browser renderer |

## Findings

- turbo q4 is clearly the best of the three (12.4% vs small's 29.2% on the same 12 clips), so the
  size is justified. It is not the shipped q8 build, so it does not defend the q8 number.
- The old single-clip 14.8% sits close to the q4 held-out figure, which is reassuring but not proof.
- The shipped q8 build needs more memory than either environment had: the 2 GB sandbox is
  OOM-killed at load, and the cloud browser renderer exits while loading the model. Clients on
  small laptops may hit the same crash. Worth a memory warning or a smaller default on low-memory
  devices, which is a product decision, not a measurement one.

## Next

1. Measure turbo q8 on the same 40 clips on a machine with 4-8 GB of RAM (free tier only).
2. Optionally extend past 40 clips; the split has 427.
3. When q8 lands, put it on /methodology and drop the q4 caveat for that number.

## Reproduce

```bash
# 1. audio (not in git): downloads the FLEURS ar_eg test archive, extracts the 40 clips at 16 kHz mono
node scripts/asr-measurement/fetch-clips.mjs

# 2. transcribe with the product's engine settings
ASR_MODEL=onnx-community/whisper-small OUT_DIR=asr-audio/fleurs-ar-eg \
  node scripts/asr-measurement/transcribe.mjs \
  scripts/asr-measurement/selection40.json /tmp/results-small.json

# 3. score and rebuild results.csv + data/fleurs-ar-eg.json
npx tsc lib/wer.ts --outDir /tmp/werjs --module es2022 --target es2022 --skipLibCheck
node scripts/asr-measurement/score.mjs /tmp/results-small.json \
  onnx-community/whisper-small scripts/asr-measurement/selection40.json \
  > scripts/asr-measurement/score-small40.json
node scripts/asr-measurement/build-results.mjs
```

`results.csv` and `data/fleurs-ar-eg.json` are generated; edit the score files, not those two.
