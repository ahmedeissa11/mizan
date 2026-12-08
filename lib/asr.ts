/**
 * Browser-side speech recognition with transformers.js (WASM, no server, no paid API).
 * Model download and inference run inside a Web Worker so the page stays responsive.
 */
export interface AsrModel {
  id: string;
  label: string;
  note: string;
  /** Quantised ONNX weights plus tokenizer: the bytes a first run has to download. */
  downloadMb: number;
  /**
   * Where the error number comes from, in words, shown next to it. A figure from a
   * single demo clip must never read as a general accuracy, and a figure from an
   * independent set must name the set and the sample size.
   */
  evidence: string;
}

export const ASR_MODELS: AsrModel[] = [
  {
    id: 'onnx-community/whisper-large-v3-turbo',
    label: 'turbo',
    note: 'الافتراضي: أعلى دقة في القياس بتاعنا، وتنزيله أول مرة كبير',
    downloadMb: 1085,
    evidence: '12.4% كلمات غلط و4.2% حروف غلط على 12 مقطع من FLEURS ar_eg، بنسخة q4. النسخة q8 اللي بتشتغل هنا في المتصفح لسه ماتقاسش، ورقمها القديم 14.8% كان على مقطع تجريبي واحد'
  },
  {
    id: 'onnx-community/whisper-small',
    label: 'small',
    note: 'أسرع وأنزل بكتير، والغلط أعلى',
    downloadMb: 249,
    evidence: '30.5% كلمات غلط و10.1% حروف غلط على 40 مقطع (291 ثانية، 509 كلمة) من مجموعة اختبار مستقلة: FLEURS ar_eg test'
  },
  {
    id: 'onnx-community/whisper-base',
    label: 'base',
    note: 'الأسرع والأخف، وغالبه غير صالح للاستخدام',
    downloadMb: 76,
    evidence: '84.3% كلمات غلط و38.1% حروف غلط على نفس الـ40 مقطع — مش صالح للاستخدام الجاد'
  }
];

export const DEFAULT_ASR_MODEL = 'onnx-community/whisper-large-v3-turbo';

/** Below this much RAM the large model is likely to take the tab down while it loads. */
export const LOW_MEMORY_GB = 4;

export interface DeviceProfile {
  /** `navigator.deviceMemory` in GB, or null where the browser does not report it. */
  deviceMemoryGb: number | null;
  cores: number | null;
}

export function readDeviceProfile(): DeviceProfile {
  if (typeof navigator === 'undefined') return { deviceMemoryGb: null, cores: null };
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null
  };
}

export type MemoryRisk = 'low' | 'unknown' | 'ok';

export function memoryRisk(profile: DeviceProfile): MemoryRisk {
  if (profile.deviceMemoryGb === null) return 'unknown';
  return profile.deviceMemoryGb < LOW_MEMORY_GB ? 'low' : 'ok';
}

/**
 * The model a first visit should start on. A device that reports too little memory
 * gets the small model automatically: a crashed tab is worse than a smaller model
 * the user can still change.
 */
export function chooseModel(profile: DeviceProfile): {
  model: string;
  reason: 'low-memory' | 'default';
  risk: MemoryRisk;
} {
  const risk = memoryRisk(profile);
  if (risk === 'low') return { model: 'onnx-community/whisper-small', reason: 'low-memory', risk };
  return { model: DEFAULT_ASR_MODEL, reason: 'default', risk };
}

/** Shown before the large model is downloaded on a device that can probably take it. */
export const LARGE_MODEL_WARNING =
  'الموديل الكبير ده بينزّل حوالي جيجا، ومحتاج ذاكرة كويسة. لو التاب وقع أو الصفحة اتقفلت، اختار small: أسرع وأنزل بكتير.';

/** Browser CPU runs roughly 2.5x real time on the measured clip. */
export const PROCESSING_RATIO = 2.5;

export function estimateProcessingSeconds(audioSeconds: number): number {
  return Math.round(audioSeconds * PROCESSING_RATIO);
}

/** Above this, starting a run without telling the user is unfair to them. */
export const LONG_AUDIO_SECONDS = 300;

export function isLongAudio(audioSeconds: number): boolean {
  return audioSeconds > LONG_AUDIO_SECONDS;
}

export function formatWait(seconds: number): string {
  if (seconds < 90) return `حوالي ${Math.round(seconds)} ثانية`;
  const minutes = Math.round(seconds / 60);
  return `حوالي ${minutes} دقيقة`;
}

export type ProgressEvent =
  | { phase: 'model'; pct: number; file: string }
  | { phase: 'decode' }
  | { phase: 'transcribe' };

export function phaseLabel(event: ProgressEvent): string {
  if (event.phase === 'model') return 'بننزّل الموديل أول مرة';
  if (event.phase === 'decode') return 'بنفك تشفير الصوت';
  return 'بنفرّغ الكلام';
}

/** Decodes any audio the browser can play into 16 kHz mono, which is what Whisper expects. */
export async function decodeToMono16k(file: File): Promise<Float32Array> {
  const bytes = await file.arrayBuffer();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(bytes.slice(0));
    const frames = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, Math.max(frames, 1), 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (text: string) => void; reject: (error: Error) => void }>();
let onProgress: ((event: ProgressEvent) => void) | null = null;

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./asr.worker.ts', import.meta.url));
  worker.onmessage = (event: MessageEvent) => {
    const data = event.data as { type: string; id?: number; text?: string; message?: string; pct?: number; file?: string; phase?: string };
    if (data.type === 'progress') {
      onProgress?.({ phase: 'model', pct: data.pct ?? 0, file: data.file ?? '' });
      return;
    }
    if (data.type === 'phase') {
      onProgress?.({ phase: 'transcribe' });
      return;
    }
    if (data.type === 'done' || data.type === 'error') {
      const entry = pending.get(data.id ?? -1);
      pending.delete(data.id ?? -1);
      if (!entry) return;
      if (data.type === 'done') entry.resolve(data.text ?? '');
      else entry.reject(new Error(data.message || 'worker failed'));
    }
  };
  worker.onerror = (event) => {
    for (const [, entry] of pending) entry.reject(new Error(event.message || 'worker crashed'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

export async function transcribeFile(
  file: File,
  options: { model?: string; onProgress?: (event: ProgressEvent) => void } = {}
): Promise<{ text: string; seconds: number; model: string }> {
  const report = options.onProgress;
  const model = options.model || DEFAULT_ASR_MODEL;
  onProgress = report ?? null;
  report?.({ phase: 'decode' });
  const audio = await decodeToMono16k(file);
  const w = ensureWorker();
  const id = nextId++;
  // Read the length before the buffer is transferred, otherwise it is detached.
  const seconds = audio.length / 16000;
  const text = await new Promise<string>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: 'transcribe', id, audio, model }, [audio.buffer]);
  });
  return { text, seconds, model };
}
