/// <reference lib="webworker" />
import { pipeline, env } from '@huggingface/transformers';


type Transcriber = (audio: Float32Array, options: Record<string, unknown>) => Promise<{
  text?: string;
  chunks?: { text: string }[];
}>;

const transcribers = new Map<string, Promise<Transcriber>>();

function load(model: string) {
  let transcriber = transcribers.get(model);
  if (!transcriber) {
    transcriber = (async () => {
      env.allowLocalModels = false;
      const pipe = await pipeline('automatic-speech-recognition', model, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
          if (info?.status === 'progress' && typeof info.progress === 'number') {
            self.postMessage({ type: 'progress', pct: Math.round(info.progress), file: info.file || '' });
          }
        }
      });
      return pipe as unknown as Transcriber;
    })().catch((error) => {
      transcribers.delete(model);
      throw error;
    });
    transcribers.set(model, transcriber);
  }
  return transcriber;
}

self.onmessage = async (event: MessageEvent) => {
  const data = event.data as { id: number; type: string; audio?: Float32Array; model?: string };
  if (data.type !== 'transcribe' || !data.audio) return;
  try {
    const run = await load(data.model || 'onnx-community/whisper-base');
    self.postMessage({ type: 'phase', phase: 'transcribe' });
    const result = await run(data.audio, {
      language: 'ar',
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5
    });
    const text = (result.text ?? result.chunks?.map((c) => c.text).join(' ') ?? '').trim();
    self.postMessage({ type: 'done', id: data.id, text });
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: (error as Error).message });
  }
};
