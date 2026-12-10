import type { SpeechMetrics } from './speech';

export type Severity = 'critical' | 'major' | 'minor' | 'info';

export type CheckId = 'script' | 'language' | 'repetition' | 'shape' | 'audio' | 'pii' | 'profanity';

export type Verdict = 'pass' | 'fail' | 'review';

/**
 * What the batch is: running sentences, or a list of single words (dictionary, terminology
 * sheet). A one-word row in sentence mode is a review item, because one word gives no context
 * to judge quality, dialect or meaning. In a word list that is the normal shape, so it is not.
 */
export type BatchMode = 'sentences' | 'words';

export interface Span {
  start: number;
  end: number;
  text: string;
}

export interface Finding {
  code: string;
  check: CheckId;
  severity: Severity;
  points: number;
  message: string;
  span?: Span;
}

export interface DialectSignal {
  lean: 'egyptian' | 'gulf' | 'levantine' | 'msa' | 'mixed' | 'unknown';
  confidence: number;
  scores: Record<string, number>;
  hits: number;
  note: string;
}

export interface AudioMetrics {
  fileName: string;
  format: 'wav' | 'mp3' | 'ogg' | 'flac' | 'm4a' | 'unknown';
  durationSec: number | null;
  silenceRatio: number | null;
  sampleRate: number | null;
  channels: number | null;
  bitsPerSample: number | null;
  charsPerSecond: number | null;
  wordsPerSecond: number | null;
  measured: { duration: boolean; silence: boolean };
  note?: string;
  /** What the local transcription heard against the uploaded transcript. */
  speech?: SpeechMetrics;
}

export interface RowMetrics {
  chars: number;
  letters: number;
  arabicLetters: number;
  arabicRatio: number;
  words: number;
  invisible: number;
  tatweel: number;
  diacritics: number;
  mixedScriptTokens: number;
  cyrillicOrGreek: number;
  replacementChars: number;
  topNgramShare: number;
  maxSentenceRepeat: number;
  nearDupOf: number | null;
  nearDupScore: number | null;
  lengthZ: number;
  piiCounts: Record<string, number>;
  dialect: DialectSignal;
  audio?: AudioMetrics;
}

export interface RowResult {
  index: number;
  text: string;
  /** Set when a reviewer fixed this row in the Data Explorer. The original stays in `text`. */
  correctedText?: string | null;
  /** Result of re-running the row checks on the corrected text. The original result is kept. */
  rescoreScore?: number | null;
  rescoreVerdict?: Verdict | null;
  rescoreFindings?: Finding[] | null;
  /** Reviewer marked the row as junk: it stays visible but drops out of the numbers and the export. */
  excluded?: boolean;
  score: number;
  verdict: Verdict;
  findings: Finding[];
  metrics: RowMetrics;
  audioFileName?: string;
}

export interface ReasonCount {
  code: string;
  label: string;
  check: CheckId;
  severity: Severity;
  count: number;
  samples: number[];
}

export interface BatchSummary {
  total: number;
  pass: number;
  fail: number;
  /** Rows that are neither a pass nor a failure: not enough context to judge them. */
  review: number;
  passRate: number;
  avgScore: number;
  medianScore: number;
  topReasons: ReasonCount[];
  checks: { check: CheckId; flagged: number }[];
  length: { min: number; median: number; p90: number; max: number };
  duplicates: { clusters: number; rows: number };
  dialects: { lean: string; rows: number }[];
  audio: {
    rows: number;
    measuredSilence: number;
    flagged: number;
    /** How many rows the speech comparison actually ran on, and how they came out. */
    speech: { checked: number; matched: number; uncertain: number; mismatch: number; unchecked: number };
  } | null;
}

export interface BatchResult {
  kind: 'text' | 'audio';
  sourceName: string;
  rows: RowResult[];
  summary: BatchSummary;
}
