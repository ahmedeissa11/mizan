/**
 * Transcribes the selected FLEURS ar_eg clips with the same engine settings the
 * product's browser worker uses (same model id, dtype q8, language ar, task
 * transcribe, chunk_length_s 30). The run is a measurement instrument only: the
 * product still has no server-side inference path.
 *
 * Usage: node scripts/asr-measurement/transcribe.mjs <selection.json> <results.json>
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pipeline, env } from '@huggingface/transformers';

env.cacheDir = '/tmp/hf-cache';
const OUT = process.env.OUT_DIR || '/tmp/fleurs/wav16';

const MODEL = process.env.ASR_MODEL || 'onnx-community/whisper-large-v3-turbo';
const selectionPath = process.argv[2] ?? '/tmp/fleurs/selection.json';
const resultsPath = process.argv[3] ?? '/tmp/fleurs/results.json';

function readWav(path) {
  const buf = readFileSync(path);
  let offset = 12;
  let fmt = null;
  let dataStart = -1;
  let dataSize = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      fmt = {
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14)
      };
    } else if (id === 'data') {
      dataStart = body;
      dataSize = Math.min(size, buf.length - body);
      break;
    }
    offset = body + size + (size % 2);
  }
  if (!fmt || dataStart < 0) throw new Error(`not a readable wav: ${path}`);
  if (fmt.bits !== 16) throw new Error(`expected 16-bit pcm in ${path}`);
  const frames = Math.floor(dataSize / (2 * fmt.channels));
  const audio = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let c = 0; c < fmt.channels; c += 1) sum += buf.readInt16LE(dataStart + (i * fmt.channels + c) * 2);
    audio[i] = sum / fmt.channels / 32768;
  }
  return { audio, sampleRate: fmt.sampleRate };
}

const clips = JSON.parse(readFileSync(selectionPath, 'utf8'));
const results = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, 'utf8')) : [];
const done = new Set(results.map((r) => r.file));

console.log(`loading ${MODEL}`);
const started = Date.now();
const asr = await pipeline('automatic-speech-recognition', MODEL, {
  dtype: 'q8',
  // The sandbox has 2 GB of RAM; the CPU arena is what pushes the large model over the edge.
  session_options: { enable_cpu_mem_arena: false, enable_mem_pattern: false }
});
console.log(`model ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);

for (const clip of clips) {
  if (done.has(clip.file)) continue;
  const path = `${OUT}/${clip.file}`;
  const { audio, sampleRate } = readWav(path);
  const t0 = Date.now();
  const output = await asr(audio, { language: 'ar', task: 'transcribe', chunk_length_s: 30 });
  const seconds = (Date.now() - t0) / 1000;
  results.push({
    file: clip.file,
    reference: clip.raw,
    hypothesis: (output.text ?? '').trim(),
    sampleRate,
    audioSeconds: Number((audio.length / sampleRate).toFixed(2)),
    transcribeSeconds: Number(seconds.toFixed(1))
  });
  writeFileSync(resultsPath, JSON.stringify(results, null, 2));
  console.log(`${clip.file} ${seconds.toFixed(1)}s :: ${(output.text ?? '').slice(0, 60)}`);
}
console.log('done', results.length);
