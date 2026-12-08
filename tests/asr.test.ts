import { describe, expect, it } from 'vitest';
import {
  ASR_MODELS,
  DEFAULT_ASR_MODEL,
  LARGE_MODEL_WARNING,
  chooseModel,
  estimateProcessingSeconds,
  formatWait,
  isLongAudio,
  memoryRisk,
  phaseLabel,
  type ProgressEvent
} from '../lib/asr';
import { toCsv } from '../lib/csv';

describe('transcribe page helpers', () => {
  it('ships turbo as the default and states where each accuracy figure comes from', () => {
    expect(DEFAULT_ASR_MODEL).toBe('onnx-community/whisper-large-v3-turbo');
    expect(ASR_MODELS.map((m) => m.label)).toEqual(['turbo', 'small', 'base']);
    expect(ASR_MODELS[0].downloadMb).toBeGreaterThan(ASR_MODELS[2].downloadMb);
    for (const model of ASR_MODELS) expect(model.evidence.length).toBeGreaterThan(20);
    // Turbo's figure is still a single clip and must say so until it is measured on a held-out set.
    expect(ASR_MODELS[0].evidence).toContain('q4');
    expect(ASR_MODELS[0].evidence).toContain('q8');
    expect(ASR_MODELS[0].evidence).toContain('FLEURS');
    // small and base are measured on the published held-out set, so they name it and its size.
    expect(ASR_MODELS[1].evidence).toContain('FLEURS');
    expect(ASR_MODELS[1].evidence).toContain('40 مقطع');
    expect(ASR_MODELS[2].evidence).toContain('40 مقطع');
  });

  it('falls back to the small model on a low-memory device and says so', () => {
    expect(chooseModel({ deviceMemoryGb: 2, cores: 4 })).toEqual({
      model: 'onnx-community/whisper-small',
      reason: 'low-memory',
      risk: 'low'
    });
    expect(chooseModel({ deviceMemoryGb: 8, cores: 8 })).toEqual({
      model: DEFAULT_ASR_MODEL,
      reason: 'default',
      risk: 'ok'
    });
    // A browser that does not report memory is not treated as low: no silent downgrade.
    expect(chooseModel({ deviceMemoryGb: null, cores: 8 }).model).toBe(DEFAULT_ASR_MODEL);
    expect(chooseModel({ deviceMemoryGb: null, cores: 8 }).risk).toBe('unknown');
    expect(memoryRisk({ deviceMemoryGb: 4, cores: 4 })).toBe('ok');
    expect(memoryRisk({ deviceMemoryGb: 3, cores: 4 })).toBe('low');
    expect(LARGE_MODEL_WARNING).toContain('small');
  });

  it('warns before a long file and estimates the wait at the measured ratio', () => {
    expect(estimateProcessingSeconds(24.3)).toBe(61);
    expect(isLongAudio(300)).toBe(false);
    expect(isLongAudio(301)).toBe(true);
    expect(formatWait(61)).toBe('حوالي 61 ثانية');
    expect(formatWait(600)).toBe('حوالي 10 دقيقة');
  });

  it('labels each stage of the run', () => {
    const events: ProgressEvent[] = [
      { phase: 'model', pct: 42, file: 'encoder.onnx' },
      { phase: 'decode' },
      { phase: 'transcribe' }
    ];
    expect(events.map(phaseLabel)).toEqual(['بننزّل الموديل أول مرة', 'بنفك تشفير الصوت', 'بنفرّغ الكلام']);
  });

  it('writes the corrected transcript as a one column CSV that survives quotes and newlines', () => {
    const text = 'قال "أهلاً" وبعدها سطر جديد\nوسطر تاني';
    const csv = toCsv([{ text }], ['text']);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const [header, ...rest] = csv.slice(1).split('\r\n');
    expect(header).toBe('text');
    expect(rest.join('\r\n')).toBe('"قال ""أهلاً"" وبعدها سطر جديد\nوسطر تاني"');
  });
});
