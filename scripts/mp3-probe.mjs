import fs from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';

const buf = fs.readFileSync('/tmp/test.mp3');
const decoder = new MPEGDecoder();
await decoder.ready;
const { channelData, samplesDecoded, sampleRate } = decoder.decode(new Uint8Array(buf));
const pcm = channelData[0];
const frame = Math.round(sampleRate * 0.02);
let silent = 0, total = 0;
for (let i = 0; i + frame <= pcm.length; i += frame) {
  let sum = 0;
  for (let j = 0; j < frame; j++) sum += pcm[i + j] * pcm[i + j];
  const rms = Math.sqrt(sum / frame);
  if (rms < 0.01) silent++;
  total++;
}
console.log(JSON.stringify({ samplesDecoded, sampleRate, seconds: pcm.length / sampleRate, silenceRatio: silent / total, frames: total }));
decoder.free();
