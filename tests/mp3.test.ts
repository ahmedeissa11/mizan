import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeAudio, decodeMp3, isMp3, silenceFromPcm } from '../lib/checks/audio';

const mp3 = readFileSync(path.join(process.cwd(), 'tests/fixtures/audio-sample.mp3'));
const transcript = 'الملف ده MP3 فيه سكوت طويل في آخره، وده بيأثر على حساب الحروف في الثانية.';

describe('mp3 decoding', () => {
  it('recognises the file as mp3', () => {
    expect(isMp3(mp3)).toBe(true);
  });

  it('decodes to pcm and measures duration and silence', async () => {
    const decoded = await decodeMp3(mp3);
    expect(decoded).not.toBeNull();
    const seconds = decoded!.pcm.length / decoded!.sampleRate;
    expect(seconds).toBeGreaterThan(4.5);
    expect(seconds).toBeLessThan(5.5);

    const silence = silenceFromPcm(decoded!.pcm, decoded!.sampleRate)!;
    expect(silence).toBeGreaterThan(0.6);
    expect(silence).toBeLessThan(0.9);
  });

  it('flags mostly silent mp3 audio when pcm is supplied', async () => {
    const decoded = await decodeMp3(mp3);
    const { metrics, findings } = analyzeAudio({
      fileName: 'audio-sample.mp3',
      text: transcript,
      bytes: mp3,
      pcm: decoded
    });
    expect(metrics.format).toBe('mp3');
    expect(metrics.measured.silence).toBe(true);
    expect(metrics.silenceRatio).toBeGreaterThan(0.6);
    expect(findings.some((f) => f.code === 'audio.mostly_silence')).toBe(true);
  });

  it('falls back to header duration when the file cannot be decoded', () => {
    const { metrics } = analyzeAudio({ fileName: 'x.mp3', text: transcript, bytes: mp3, pcm: null });
    expect(metrics.measured.duration).toBe(true);
    expect(metrics.measured.silence).toBe(false);
  });
});
