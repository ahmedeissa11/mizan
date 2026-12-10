import { charErrorRate, pct, wordErrorRate } from './wer';

/**
 * Comparing a transcript with what the audio actually says.
 *
 * The audio is transcribed in the browser (Whisper through transformers.js, WASM, no server
 * and no paid API) and that transcript is scored against the uploaded one with word and
 * character error rates. Nothing leaves the device, and the model is a free download.
 *
 * The bands below come from the model's measured error, not from taste. On the 40 FLEURS
 * ar_eg test clips whisper-small scored 30.5% word error and 10.1% character error, and its
 * worst single clip was 73.7%. So a transcript that says the same words lands well under the
 * match line, and a transcript of the right length that says something else lands near 100%.
 * Anything between the two lines is reported as "could not judge", never as a verdict.
 */
export const SPEECH_MODEL = 'onnx-community/whisper-small';
export const SPEECH_MODEL_LABEL = 'whisper-small';
/** Quantised weights plus tokenizer: what the first run downloads. */
export const SPEECH_MODEL_MB = 249;

/** What the model itself does on a transcript that is right. Published at /measurement/fleurs-ar-eg/. */
export const SPEECH_MEASURED = {
  clips: 40,
  wer: 0.305,
  cer: 0.101,
  worstWer: 0.737
} as const;

/** Same words: below both lines, the model's own error explains the difference. */
export const MATCH_MAX_WER = 0.5;
export const MATCH_MAX_CER = 0.25;
/** Different words: above either line, the model's error cannot explain the difference. */
export const MISMATCH_MIN_WER = 0.85;
export const MISMATCH_MIN_CER = 0.6;
/** Under this many reference words there is too little speech for the comparison to mean anything. */
export const MIN_REF_WORDS = 8;
/** A file that is mostly silence has no speech to compare the transcript with. */
export const MAX_SILENCE_FOR_SPEECH = 0.65;

export type SpeechVerdict = 'match' | 'uncertain' | 'mismatch' | 'unchecked';

export interface SpeechMetrics {
  model: string;
  verdict: SpeechVerdict;
  /** 0..1, rounded to four decimals. Null when the comparison could not run. */
  wer: number | null;
  cer: number | null;
  refWords: number;
  hypWords: number;
  errors: number;
  /** Why the comparison did not run, or the band the result fell into, in words. */
  note?: string;
}

export interface SpeechInput {
  /** The transcript the user uploaded. */
  reference: string;
  /** What the local model heard in the file. */
  hypothesis: string;
  model?: string;
  /** Silence share of the file, when it was measured: a silent file has nothing to compare. */
  silenceRatio?: number | null;
}

const round4 = (value: number) => Math.round(value * 10000) / 10000;

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/**
 * One audio row's speech comparison. Never throws: a comparison that cannot be made
 * comes back as `unchecked` with the reason, which the report shows instead of a verdict.
 */
export function compareSpeech(input: SpeechInput): SpeechMetrics {
  const model = input.model || SPEECH_MODEL;
  const refWords = wordCount(input.reference);
  const hypWords = wordCount(input.hypothesis);

  const unchecked = (note: string): SpeechMetrics => ({
    model,
    verdict: 'unchecked',
    wer: null,
    cer: null,
    refWords,
    hypWords,
    errors: 0,
    note
  });

  if (!input.hypothesis.trim()) {
    return unchecked('التفريغ المحلي مطلعش أي كلام من الملف ده.');
  }
  if (refWords < MIN_REF_WORDS) {
    return unchecked(`النص ${refWords} كلمة بس، وده أقل من ${MIN_REF_WORDS} كلمة، فمفيش كلام كفاية للمقارنة.`);
  }
  if (typeof input.silenceRatio === 'number' && input.silenceRatio > MAX_SILENCE_FOR_SPEECH) {
    return unchecked(
      `${Math.round(input.silenceRatio * 100)}% من الملف سكوت، فمفيش كلام كفاية للمقارنة بالنص.`
    );
  }

  const word = wordErrorRate(input.reference, input.hypothesis);
  const char = charErrorRate(input.reference, input.hypothesis);
  const base = {
    model,
    wer: round4(word.rate),
    cer: round4(char.rate),
    refWords,
    hypWords,
    errors: word.errors
  };

  if (word.rate <= MATCH_MAX_WER && char.rate <= MATCH_MAX_CER) {
    return { ...base, verdict: 'match' };
  }
  if (word.rate >= MISMATCH_MIN_WER || char.rate >= MISMATCH_MIN_CER) {
    return { ...base, verdict: 'mismatch' };
  }
  return {
    ...base,
    verdict: 'uncertain',
    note: `الاختلاف ${pct(word.rate)}% كلمات و${pct(char.rate)}% حروف، وده جوّه هامش غلط الموديل نفسه.`
  };
}

export const SPEECH_VERDICT_LABEL: Record<SpeechVerdict, string> = {
  match: 'الكلام مطابق للنص',
  uncertain: 'محتاج مراجعة',
  mismatch: 'الكلام مش مطابق',
  unchecked: 'مش متحقق'
};

/** One line for the row, with the numbers that produced it. */
export function speechSummary(metrics: SpeechMetrics): string {
  if (metrics.verdict === 'unchecked') return SPEECH_VERDICT_LABEL.unchecked;
  return `${SPEECH_VERDICT_LABEL[metrics.verdict]} · ${pct(metrics.wer ?? 0)}% اختلاف كلمات`;
}
