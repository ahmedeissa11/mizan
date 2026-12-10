import { describe, expect, it } from 'vitest';
import { analyzeAudio, isMp3, isWav, mp3Duration, parseWav } from '../lib/checks/audio';

interface WavOptions {
  seconds: number;
  sampleRate?: number;
  silentRatio?: number;
  amplitude?: number;
}

function makeWav({ seconds, sampleRate = 16000, silentRatio = 0, amplitude = 0.4 }: WavOptions): Buffer {
  const frames = Math.round(seconds * sampleRate);
  const silentFrames = Math.round(frames * silentRatio);
  const dataSize = frames * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < frames; i += 1) {
    const silent = i >= frames - silentFrames;
    const value = silent ? 0 : Math.round(Math.sin((2 * Math.PI * 300 * i) / sampleRate) * 32767 * amplitude);
    buf.writeInt16LE(value, 44 + i * 2);
  }
  return buf;
}

const transcript = 'أهلا بيك في ميزان، الأداة دي بتفحص جودة الداتا العربية قبل التدريب.';

describe('wav parsing', () => {
  it('recognises a wav container', () => {
    expect(isWav(makeWav({ seconds: 1 }))).toBe(true);
  });

  it('reads duration from the fmt and data chunks', () => {
    const info = parseWav(makeWav({ seconds: 2, sampleRate: 16000 }));
    expect(info).not.toBeNull();
    expect(info!.durationSec).toBeCloseTo(2, 2);
    expect(info!.sampleRate).toBe(16000);
    expect(info!.channels).toBe(1);
  });

  it('measures the silent portion', () => {
    const info = parseWav(makeWav({ seconds: 4, silentRatio: 0.5 }));
    expect(info!.silenceRatio).toBeGreaterThan(0.45);
    expect(info!.silenceRatio).toBeLessThan(0.56);
  });

  it('returns null for a non wav buffer', () => {
    expect(parseWav(Buffer.from('not audio at all'))).toBeNull();
  });
});

describe('transcript to audio fit', () => {
  it('accepts a matching transcript', () => {
    const result = analyzeAudio({ fileName: 'ok.wav', text: transcript, bytes: makeWav({ seconds: 6 }) });
    expect(result.metrics.measured.duration).toBe(true);
    expect(result.metrics.charsPerSecond).toBeGreaterThan(6);
    expect(result.metrics.charsPerSecond).toBeLessThan(24);
    // Nothing that costs points: the only audio finding left is the note that the speech
    // comparison did not run, which is the truth for a row that was never transcribed.
    expect(result.findings.filter((f) => f.check === 'audio' && f.points > 0)).toHaveLength(0);
    expect(result.findings.map((f) => f.code)).toContain('audio.speech_unchecked');
  });

  it('flags a transcript that is far too long for the audio', () => {
    const result = analyzeAudio({ fileName: 'long.wav', text: transcript.repeat(4), bytes: makeWav({ seconds: 3 }) });
    expect(result.findings.some((f) => f.code === 'audio.transcript_long')).toBe(true);
  });

  it('flags a transcript that is too short for the audio', () => {
    const result = analyzeAudio({ fileName: 'short.wav', text: 'أهلا', bytes: makeWav({ seconds: 20 }) });
    expect(result.findings.some((f) => f.code === 'audio.transcript_short')).toBe(true);
  });

  it('flags an empty transcript as critical', () => {
    const result = analyzeAudio({ fileName: 'empty.wav', text: '', bytes: makeWav({ seconds: 5 }) });
    const finding = result.findings.find((f) => f.code === 'audio.empty_transcript');
    expect(finding?.severity).toBe('critical');
  });

  it('flags a mostly silent file', () => {
    const result = analyzeAudio({ fileName: 'quiet.wav', text: transcript, bytes: makeWav({ seconds: 8, silentRatio: 0.8 }) });
    expect(result.findings.some((f) => f.code === 'audio.mostly_silence')).toBe(true);
  });

  it('reports unreadable audio without crashing', () => {
    const result = analyzeAudio({ fileName: 'x.ogg', text: transcript, bytes: Buffer.from('junk') });
    expect(result.findings.some((f) => f.code === 'audio.unreadable')).toBe(true);
    expect(result.metrics.durationSec).toBeNull();
  });
});

describe('mp3 handling', () => {
  it('detects an ID3 tagged mp3 and keeps silence unmeasured', () => {
    const buf = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200)]);
    expect(isMp3(buf)).toBe(true);
    const result = analyzeAudio({ fileName: 'a.mp3', text: transcript, bytes: buf });
    expect(result.metrics.format).toBe('mp3');
    expect(result.metrics.measured.silence).toBe(false);
  });

  it('returns null duration when no frame header is found', () => {
    expect(mp3Duration(Buffer.from('ID3' + 'x'.repeat(50)))).toBeNull();
  });
});
