import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeAudio, decodeAudio, detectFormat, mp4Duration, silenceFromPcm } from '../lib/checks/audio';

const read = (name: string) => readFileSync(path.join(process.cwd(), 'tests/fixtures', name));
const transcript = 'ده ملف صوتي فيه سكوت طويل في آخره عشان نتأكد إن الأداة بتقيسه صح.';

describe('audio formats', () => {
  it('detects each container by magic bytes', () => {
    expect(detectFormat(read('tone-opus.ogg'))).toBe('ogg');
    expect(detectFormat(read('tone.flac'))).toBe('flac');
    expect(detectFormat(read('tone.m4a'))).toBe('m4a');
  });

  it('decodes ogg opus and measures silence', async () => {
    const pcm = await decodeAudio(read('tone-opus.ogg'));
    expect(pcm).not.toBeNull();
    const seconds = pcm!.pcm.length / pcm!.sampleRate;
    expect(seconds).toBeGreaterThan(3.5);
    expect(seconds).toBeLessThan(4.6);
    const silence = silenceFromPcm(pcm!.pcm, pcm!.sampleRate)!;
    expect(silence).toBeGreaterThan(0.5);
    expect(silence).toBeLessThan(0.8);
  });

  it('decodes flac and measures silence', async () => {
    const pcm = await decodeAudio(read('tone.flac'));
    expect(pcm).not.toBeNull();
    const seconds = pcm!.pcm.length / pcm!.sampleRate;
    expect(seconds).toBeGreaterThan(3.5);
    expect(seconds).toBeLessThan(4.6);
    const silence = silenceFromPcm(pcm!.pcm, pcm!.sampleRate)!;
    expect(silence).toBeGreaterThan(0.5);
    expect(silence).toBeLessThan(0.8);
  });

  it('reads m4a duration from the container and says silence is not measured', () => {
    const bytes = read('tone.m4a');
    const duration = mp4Duration(bytes);
    expect(duration).not.toBeNull();
    expect(duration!).toBeGreaterThan(3.5);
    expect(duration!).toBeLessThan(4.6);

    const { metrics, findings } = analyzeAudio({ fileName: 'tone.m4a', text: transcript, bytes, pcm: null });
    expect(metrics.format).toBe('m4a');
    expect(metrics.measured.duration).toBe(true);
    expect(metrics.measured.silence).toBe(false);
    expect(metrics.note).toContain('M4A');
    expect(findings.some((f) => f.code === 'audio.mostly_silence')).toBe(false);
  });

  it('measures ogg silence end to end through analyzeAudio', async () => {
    const bytes = read('tone-opus.ogg');
    const pcm = await decodeAudio(bytes);
    const { metrics, findings } = analyzeAudio({ fileName: 'tone-opus.ogg', text: transcript, bytes, pcm });
    expect(metrics.format).toBe('ogg');
    expect(metrics.measured.silence).toBe(true);
    expect(metrics.silenceRatio).toBeGreaterThan(0.55);
    expect(
      findings.some((f) => f.code === 'audio.mostly_silence' || f.code === 'audio.high_silence')
    ).toBe(true);
  });
});
