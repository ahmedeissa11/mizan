import type { AudioMetrics, Finding } from '../types';
import { compareSpeech, MISMATCH_MIN_WER, SPEECH_MEASURED, SPEECH_MODEL, type SpeechMetrics } from '../speech';
import { pct } from '../wer';
import { countMatches, ARABIC_LETTER_RE, LATIN_RE } from './text';

export interface WavInfo {
  durationSec: number;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  silenceRatio: number | null;
}

export function isWav(buf: Buffer): boolean {
  return buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE';
}

export function isMp3(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (buf.toString('ascii', 0, 3) === 'ID3') return true;
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}

/** Minimal RIFF/WAVE reader: duration from the fmt chunk, silence from 16-bit PCM samples. */
export function parseWav(buf: Buffer): WavInfo | null {
  if (!isWav(buf)) return null;
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let byteRate = 0;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      byteRate = buf.readUInt32LE(body + 8);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === 'data') {
      dataStart = body;
      dataSize = Math.min(size, buf.length - body);
      break;
    }
    offset = body + size + (size % 2);
  }

  if (!sampleRate || !channels || !byteRate || dataStart < 0) return null;
  const durationSec = dataSize / byteRate;

  let silenceRatio: number | null = null;
  if (bitsPerSample === 16 && channels > 0) {
    const frameSamples = Math.max(1, Math.round(sampleRate * 0.02));
    const bytesPerFrame = 2 * channels;
    const totalFrames = Math.floor(dataSize / (frameSamples * bytesPerFrame));
    if (totalFrames > 0) {
      let silentFrames = 0;
      for (let f = 0; f < totalFrames; f += 1) {
        let sumSquares = 0;
        let count = 0;
        const start = dataStart + f * frameSamples * bytesPerFrame;
        for (let s = 0; s < frameSamples; s += 1) {
          const sample = buf.readInt16LE(start + s * bytesPerFrame);
          sumSquares += sample * sample;
          count += 1;
        }
        const rms = Math.sqrt(sumSquares / Math.max(1, count)) / 32768;
        if (rms < 0.01) silentFrames += 1;
      }
      silenceRatio = silentFrames / totalFrames;
    }
  }

  return { durationSec, sampleRate, channels, bitsPerSample, silenceRatio };
}

const MP3_BITRATES_V1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MP3_RATES = [44100, 48000, 32000, 0];

/** Duration only. Silence is not measured for MP3 (no decoder is bundled). */
export function mp3Duration(buf: Buffer): number | null {
  let offset = 0;
  if (buf.toString('ascii', 0, 3) === 'ID3' && buf.length > 10) {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    offset = 10 + size;
  }
  for (let i = offset; i + 4 < buf.length; i += 1) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      const bitrateIdx = (buf[i + 2] >> 4) & 0x0f;
      const rateIdx = (buf[i + 2] >> 2) & 0x03;
      const bitrate = MP3_BITRATES_V1L3[bitrateIdx] * 1000;
      const rate = MP3_RATES[rateIdx];
      if (!bitrate || !rate) continue;
      return ((buf.length - i) * 8) / bitrate;
    }
  }
  return null;
}

export interface DecodedPcm {
  pcm: Float32Array;
  sampleRate: number;
}

/** Silence ratio over 20 ms frames, -40 dBFS threshold, same rule as the WAV path. */
export function silenceFromPcm(pcm: Float32Array, sampleRate: number, threshold = 0.01): number | null {
  const frameSamples = Math.max(1, Math.round(sampleRate * 0.02));
  const totalFrames = Math.floor(pcm.length / frameSamples);
  if (!totalFrames) return null;
  let silent = 0;
  for (let f = 0; f < totalFrames; f += 1) {
    let sum = 0;
    const start = f * frameSamples;
    for (let s = 0; s < frameSamples; s += 1) {
      const v = pcm[start + s];
      sum += v * v;
    }
    if (Math.sqrt(sum / frameSamples) < threshold) silent += 1;
  }
  return silent / totalFrames;
}

/**
 * Decodes MP3 to mono PCM with an inlined WASM decoder (mpg123), so silence can be
 * measured on MP3 the same way as WAV. Returns null when the file cannot be decoded.
 */
export async function decodeMp3(bytes: Buffer): Promise<DecodedPcm | null> {
  try {
    const { MPEGDecoder } = await import('mpg123-decoder');
    const decoder = new MPEGDecoder();
    await decoder.ready;
    const { channelData, samplesDecoded, sampleRate } = decoder.decode(new Uint8Array(bytes));
    decoder.free();
    if (!channelData || channelData.length === 0 || !samplesDecoded || !sampleRate) return null;
    let mono: Float32Array;
    if (channelData.length === 1) {
      mono = channelData[0];
    } else {
      mono = new Float32Array(samplesDecoded);
      for (const channel of channelData) {
        for (let i = 0; i < mono.length; i += 1) mono[i] += channel[i] / channelData.length;
      }
    }
    return { pcm: mono, sampleRate };
  } catch {
    return null;
  }
}

export type AudioFormat = 'wav' | 'mp3' | 'ogg' | 'flac' | 'm4a' | 'unknown';

export function detectFormat(buf: Buffer): AudioFormat {
  if (isWav(buf)) return 'wav';
  if (isMp3(buf)) return 'mp3';
  if (buf.length > 4) {
    const head = buf.toString('ascii', 0, 4);
    if (head === 'OggS') return 'ogg';
    if (head === 'fLaC') return 'flac';
    if (buf.toString('ascii', 4, 8) === 'ftyp') return 'm4a';
  }
  return 'unknown';
}

interface DecoderLike {
  ready: Promise<unknown>;
  decodeFile?: (b: Uint8Array) => Promise<{ channelData: Float32Array[]; samplesDecoded: number; sampleRate: number }>;
  decode: (b: Uint8Array) => { channelData: Float32Array[]; samplesDecoded: number; sampleRate: number };
  free: () => void;
}

async function decodeWith(factory: () => Promise<DecoderLike>, bytes: Buffer): Promise<DecodedPcm | null> {
  try {
    const decoder = await factory();
    await decoder.ready;
    const input = new Uint8Array(bytes);
    // Whole-file decoders expose decodeFile (async); decode is the streaming variant.
    const result = decoder.decodeFile ? await decoder.decodeFile(input) : decoder.decode(input);
    const { channelData, samplesDecoded, sampleRate } = result || {};
    decoder.free();
    if (!channelData || channelData.length === 0 || !samplesDecoded || !sampleRate) return null;
    let mono: Float32Array;
    if (channelData.length === 1) {
      mono = channelData[0];
    } else {
      mono = new Float32Array(samplesDecoded);
      for (const channel of channelData) {
        for (let i = 0; i < mono.length; i += 1) mono[i] += channel[i] / channelData.length;
      }
    }
    return { pcm: mono, sampleRate };
  } catch {
    return null;
  }
}

export async function decodeOggOpus(bytes: Buffer): Promise<DecodedPcm | null> {
  const { OggOpusDecoder } = await import('ogg-opus-decoder');
  return decodeWith(async () => new OggOpusDecoder() as unknown as DecoderLike, bytes);
}

export async function decodeFlac(bytes: Buffer): Promise<DecodedPcm | null> {
  const { FLACDecoder } = await import('@wasm-audio-decoders/flac');
  return decodeWith(async () => new FLACDecoder() as unknown as DecoderLike, bytes);
}

/** M4A/AAC has no free decoder bundled here, so only the container duration is read. */
export function mp4Duration(buf: Buffer): number | null {
  try {
    let offset = 0;
    while (offset + 8 <= buf.length) {
      const size = buf.readUInt32BE(offset);
      const type = buf.toString('ascii', offset + 4, offset + 8);
      if (size < 8) return null;
      if (type === 'moov') {
        let inner = offset + 8;
        const end = Math.min(offset + size, buf.length);
        while (inner + 8 <= end) {
          const innerSize = buf.readUInt32BE(inner);
          const innerType = buf.toString('ascii', inner + 4, inner + 8);
          if (innerSize < 8) return null;
          if (innerType === 'mvhd') {
            const version = buf[inner + 8];
            if (version === 1) {
              const timescale = buf.readUInt32BE(inner + 28);
              const duration = Number(buf.readBigUInt64BE(inner + 32));
              return timescale ? duration / timescale : null;
            }
            const timescale = buf.readUInt32BE(inner + 20);
            const duration = buf.readUInt32BE(inner + 24);
            return timescale ? duration / timescale : null;
          }
          inner += innerSize;
        }
        return null;
      }
      offset += size;
    }
  } catch {
    return null;
  }
  return null;
}

/** Decodes any supported compressed format to mono PCM. Returns null when it cannot. */
export async function decodeAudio(bytes: Buffer): Promise<DecodedPcm | null> {
  switch (detectFormat(bytes)) {
    case 'mp3':
      return decodeMp3(bytes);
    case 'ogg':
      return decodeOggOpus(bytes);
    case 'flac':
      return decodeFlac(bytes);
    default:
      return null;
  }
}

export interface AudioInput {
  fileName: string;
  text: string;
  bytes: Buffer;
  /** Present when the caller decoded the file up front (MP3). */
  pcm?: DecodedPcm | null;
  /**
   * What the browser's local model heard in this file. Absent when the comparison was not
   * run: the row then says so instead of claiming the transcript matches the speech.
   */
  speech?: { hypothesis: string; model?: string } | null;
}


/**
 * The speech comparison, turned into one finding per row.
 *
 * A row whose audio was never transcribed says so (no points, no verdict change): the report
 * must never read "the transcript matches" when nothing compared the two. A row the model
 * could not judge (its own error band) goes to a human. Only a transcript that is clearly not
 * what the file says costs points.
 */
function speechFindings(
  input: AudioInput,
  silenceRatio: number | null,
  findings: Finding[]
): SpeechMetrics | undefined {
  if (!input.speech) {
    findings.push({
      code: 'audio.speech_unchecked',
      check: 'audio',
      severity: 'info',
      points: 0,
      message: 'السطر ده ماتطابقش الكلام فيه: مفيش تفريغ محلي للملف، فمفيش حكم على مطابقة النص للصوت.'
    });
    return undefined;
  }

  const metrics = compareSpeech({
    reference: input.text,
    hypothesis: input.speech.hypothesis,
    model: input.speech.model || SPEECH_MODEL,
    silenceRatio
  });

  if (metrics.verdict === 'mismatch') {
    findings.push({
      code: 'audio.speech_mismatch',
      check: 'audio',
      severity: 'major',
      points: 15,
      message:
        `الكلام المسموع مش هو النص المكتوب: ${pct(metrics.wer ?? 0)}% من كلمات النص مش موجودة في التفريغ، ` +
        `و${pct(metrics.cer ?? 0)}% على مستوى الحروف (الحد ${pct(MISMATCH_MIN_WER)}%). يا الترانسكريبت مش للملف ده، ` +
        'يا الكلام اتغير فيه حاجة كبيرة.'
    });
  } else if (metrics.verdict === 'uncertain') {
    findings.push({
      code: 'audio.speech_uncertain',
      check: 'audio',
      severity: 'info',
      points: 0,
      message:
        `مقدرناش نحكم على المطابقة: الاختلاف ${pct(metrics.wer ?? 0)}% كلمات و${pct(metrics.cer ?? 0)}% حروف، ` +
        `وده جوّه هامش غلط الموديل نفسه (متوسط ${pct(SPEECH_MEASURED.wer)}% على ${SPEECH_MEASURED.clips} مقطع مطابق). ` +
        'محتاج مراجعة بشرية.'
    });
  } else if (metrics.verdict === 'unchecked') {
    findings.push({
      code: 'audio.speech_unchecked',
      check: 'audio',
      severity: 'info',
      points: 0,
      message: `مقارنة الكلام ماتعملتش: ${metrics.note ?? 'الملف مش فيه كلام كفاية.'}`
    });
  }

  return metrics;
}

export function analyzeAudio(input: AudioInput): { metrics: AudioMetrics; findings: Finding[] } {
  const findings: Finding[] = [];
  const letters = countMatches(input.text, ARABIC_LETTER_RE) + countMatches(input.text, LATIN_RE);
  const words = input.text.trim() ? input.text.trim().split(/\s+/).length : 0;

  let format: AudioMetrics['format'] = 'unknown';
  let durationSec: number | null = null;
  let silenceRatio: number | null = null;
  let sampleRate: number | null = null;
  let channels: number | null = null;
  let bitsPerSample: number | null = null;
  let note: string | undefined;

  const wav = parseWav(input.bytes);
  if (wav) {
    format = 'wav';
    durationSec = wav.durationSec;
    silenceRatio = wav.silenceRatio;
    sampleRate = wav.sampleRate;
    channels = wav.channels;
    bitsPerSample = wav.bitsPerSample;
    if (silenceRatio === null) note = 'ملف WAV بترميز مش 16-bit، فنسبة السكوت ماتقدرتش تتحسب.';
  } else if (detectFormat(input.bytes) === 'mp3') {
    format = 'mp3';
    if (input.pcm && input.pcm.pcm.length > 0) {
      durationSec = input.pcm.pcm.length / input.pcm.sampleRate;
      silenceRatio = silenceFromPcm(input.pcm.pcm, input.pcm.sampleRate);
      sampleRate = input.pcm.sampleRate;
      channels = null;
      note =
        silenceRatio === null
          ? 'MP3: المدة اتقاست بعد فك الترميز، ونسبة السكوت مش مقاسة.'
          : 'MP3: المدة ونسبة السكوت اتقاسوا بعد فك الترميز (mpg123 WASM).';
    } else {
      durationSec = mp3Duration(input.bytes);
      note = 'MP3: المدة من هيدر الفريمات، وفك الترميز فشل فنسبة السكوت مش مقاسة.';
    }
  } else if (['ogg', 'flac', 'm4a'].includes(detectFormat(input.bytes))) {
    const fmt = detectFormat(input.bytes) as 'ogg' | 'flac' | 'm4a';
    format = fmt;
    if (input.pcm && input.pcm.pcm.length > 0) {
      durationSec = input.pcm.pcm.length / input.pcm.sampleRate;
      silenceRatio = silenceFromPcm(input.pcm.pcm, input.pcm.sampleRate);
      sampleRate = input.pcm.sampleRate;
      note = `${fmt.toUpperCase()}: المدة ونسبة السكوت اتقاسوا بعد فك الترميز.`;
    } else if (fmt === 'm4a') {
      durationSec = mp4Duration(input.bytes);
      note = 'M4A/AAC: المدة اتقرأت من الكونتينر، ونسبة السكوت مش مقاسة (مفيش ديكودر AAC مجاني في السيرفر).';
    } else {
      note = `${fmt.toUpperCase()}: فك الترميز فشل، فمفيش مدة ولا نسبة سكوت.`;
    }
  } else {
    note = 'الصيغة مش مدعومة: WAV، MP3، OGG (Opus)، FLAC، أو M4A (مدة بس).';
  }

  const charsPerSecond = durationSec && durationSec > 0 ? letters / durationSec : null;
  const wordsPerSecond = durationSec && durationSec > 0 ? words / durationSec : null;

  if (durationSec === null) {
    findings.push({
      code: 'audio.unreadable',
      check: 'audio',
      severity: 'major',
      points: 15,
      message: 'مقدرناش نقرا مدة الملف الصوتي، فمقارنة النص بالصوت ماتعملتش.'
    });
  } else {
    if (letters === 0) {
      findings.push({
        code: 'audio.empty_transcript',
        check: 'audio',
        severity: 'critical',
        points: 40,
        message: 'في ملف صوتي من غير أي نص مكتوب، فالسطر ملوش ترانسكريبت أصلاً.'
      });
    } else if (charsPerSecond !== null && charsPerSecond < 5) {
      findings.push({
        code: 'audio.transcript_short',
        check: 'audio',
        severity: 'major',
        points: 15,
        message: `النص أقصر بكتير من الصوت: ${charsPerSecond.toFixed(1)} حرف/ثانية (المعتاد 6–24). يعني جزء من الكلام مش مكتوب.`
      });
    } else if (charsPerSecond !== null && charsPerSecond > 24) {
      findings.push({
        code: 'audio.transcript_long',
        check: 'audio',
        severity: 'major',
        points: 15,
        message: `النص أطول من الصوت: ${charsPerSecond.toFixed(1)} حرف/ثانية (المعتاد 6–24). يعني النص أطول من المدة اللي الكلام محتاجها.`
      });
    }

    if (silenceRatio !== null) {
      if (silenceRatio > 0.65) {
        findings.push({
          code: 'audio.mostly_silence',
          check: 'audio',
          severity: 'major',
          points: 15,
          message: `أغلب الملف سكوت: ${(silenceRatio * 100).toFixed(0)}% من المدة تحت -40dB. يا إما الملف فاضي، يا إما فيه موسيقى/حشو.`
        });
      } else if (silenceRatio > 0.5) {
        findings.push({
          code: 'audio.high_silence',
          check: 'audio',
          severity: 'minor',
          points: 6,
          message: `نسبة السكوت عالية: ${(silenceRatio * 100).toFixed(0)}% من المدة.`
        });
      }
      if (silenceRatio > 0.5 && charsPerSecond !== null && charsPerSecond > 20) {
        findings.push({
          code: 'audio.mismatch',
          check: 'audio',
          severity: 'major',
          points: 15,
          message: 'النص طويل والصوت فيه سكوت كبير في نفس الوقت: النص والصوت غالبًا مش لنفس المقطع.'
        });
      }
    }
  }

  const speech = speechFindings(input, silenceRatio, findings);

  const metrics: AudioMetrics = {
    fileName: input.fileName,
    format,
    durationSec: durationSec === null ? null : Math.round(durationSec * 100) / 100,
    silenceRatio: silenceRatio === null ? null : Math.round(silenceRatio * 1000) / 1000,
    sampleRate,
    channels,
    bitsPerSample,
    charsPerSecond: charsPerSecond === null ? null : Math.round(charsPerSecond * 10) / 10,
    wordsPerSecond: wordsPerSecond === null ? null : Math.round(wordsPerSecond * 100) / 100,
    measured: { duration: durationSec !== null, silence: silenceRatio !== null },
    note,
    speech
  };

  return { metrics, findings };
}
