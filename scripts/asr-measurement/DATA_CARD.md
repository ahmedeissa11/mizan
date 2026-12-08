# Data card: FLEURS `ar_eg` measurement set

## What this is

40 clips from the FLEURS Arabic (Egypt) test split. They are the held-out set behind the speech
recognition numbers on the site's methodology page. This card says where they come from, what the
licence allows, and what is and is not stored in this repository.

## Corpus and provenance

- Corpus: FLEURS (Few-shot Learning Evaluation of Universal Representations of Speech), config
  `ar_eg`, split `test`.
- Source: <https://huggingface.co/datasets/google/fleurs>. The dataset card and the Hub metadata
  both declare `license: cc-by-4.0`.
- Paper: <https://arxiv.org/abs/2205.12446> (Conneau et al., 2022), itself CC BY 4.0.
- FLEURS sentences come from the FLoRes-101 benchmark (also CC BY 4.0) and were read by paid native
  speakers, three recordings per sentence.

Licence checked against those two sources on 2026-12-08, not assumed.

## What the licence permits

CC BY 4.0 allows redistribution, including commercial use, provided you give attribution, link the
licence, and state what you changed. So the reference transcripts can be redistributed here, and the
audio could be too. This repository keeps the transcripts and the derived scores and leaves the audio
out: 9 MB of binary does not belong in git when it can be fetched from the corpus in one command.
The measurement results are a derivative work and are published under the same licence.

## What is in this repository

- `references40.tsv` — clip id, file name, seconds, reference transcript for the 40 clips used.
- `selection40.json` — the selection record: same ids, durations and references, plus sample counts.
- `results.csv` — one row per measured run: model, quantisation, clip count, audio seconds, reference
  words, WER, CER, environment, date, and the score file it came from.
- `score-small40.json`, `score-base40.json`, `score-turbo12.json` — per-clip scores behind that CSV.
- `transcribe.mjs`, `score.mjs`, `build-results.mjs`, `fetch-clips.mjs` — the scripts that reproduce
  the numbers and regenerate `results.csv` and `data/fleurs-ar-eg.json`.

## What is not in this repository

- The audio. `node scripts/asr-measurement/fetch-clips.mjs` downloads the public `ar_eg` test archive
  from the corpus host and extracts these 40 clips into `asr-audio/fleurs-ar-eg/` (gitignored) as
  16 kHz mono 16-bit PCM.
- The model weights. transformers.js downloads them at run time; nothing is vendored.

## Selection

First 40 clips of the `ar_eg` test split with a duration between 4 and 9 seconds, ordered by file id.
No hand-picking: the rule is fixed, so anyone can rebuild the same set. Totals: 40 clips, 291.3
seconds of audio, 509 reference words.

## Changes made to the source data

1. Subset: 40 of the 427 clips in the test split.
2. Audio decoded to 16 kHz mono 16-bit PCM for the measurement runs.
3. Reference text kept verbatim in `references40.tsv` and `selection40.json`; the scoring
   normalisation (tashkeel, tatweel, bidi marks, alef/ya/ta-marbuta folding, digits, punctuation,
   spacing) is applied when scoring, never stored as "the" reference.

## Attribution

FLEURS: Conneau et al., "FLEURS: Few-shot Learning Evaluation of Universal Representations of
Speech", 2022, CC BY 4.0. Dataset: google/fleurs on Hugging Face. Changes made: the subset, the
audio conversion and the omission of the audio described above.

## Known limits of this measurement

- 40 clips is a small sample; the split has 427.
- turbo is measured in its q4 build on 12 clips. The shipped q8 build is **not measured** here; it
  needs more memory than the measurement environments had. The methodology page says so.
