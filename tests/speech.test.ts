import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  MATCH_MAX_WER,
  MIN_REF_WORDS,
  MISMATCH_MIN_WER,
  SPEECH_MEASURED,
  compareSpeech
} from '../lib/speech';
import { analyzeAudio } from '../lib/checks/audio';
import { summarize } from '../lib/checks/score';
import { analyzeBatch } from '../lib/checks';
import { wordErrorRate } from '../lib/wer';

/**
 * The bands are only honest if real model output on real, matching transcripts never lands in
 * the mismatch band. results-small40.json holds what whisper-small actually produced for the
 * 40 FLEURS ar_eg clips whose references are in the same file.
 */
const measured: { file: string; reference: string; hypothesis: string; audioSeconds: number }[] = JSON.parse(
  readFileSync(path.join(process.cwd(), 'scripts/asr-measurement/results-small40.json'), 'utf8')
);

describe('speech comparison', () => {
  it('never calls a real matching transcript a mismatch', () => {
    expect(measured.length).toBe(40);
    for (const clip of measured) {
      const result = compareSpeech({ reference: clip.reference, hypothesis: clip.hypothesis });
      expect(result.verdict).not.toBe('mismatch');
    }
  });

  it('agrees with the published error rate for the model', () => {
    const totals = measured.reduce(
      (acc, clip) => {
        const counts = wordErrorRate(clip.reference, clip.hypothesis);
        return { ref: acc.ref + counts.ref, errors: acc.errors + counts.errors };
      },
      { ref: 0, errors: 0 }
    );
    const wer = totals.errors / totals.ref;
    // The page publishes 30.5% from the same rows; the bands must sit on that number, not on a guess.
    expect(wer).toBeGreaterThan(0.25);
    expect(wer).toBeLessThan(0.36);
    // The match band has to sit above the model's own error, or a correct transcript would
    // be marked uncertain; the mismatch band has to sit above its worst measured clip.
    expect(MISMATCH_MIN_WER).toBeGreaterThan(SPEECH_MEASURED.worstWer);
    expect(MATCH_MAX_WER).toBeGreaterThan(wer);
  });

  it('catches a transcript of the right length that says something else', () => {
    const reference = measured[0].reference;
    // Same shape, same number of words, entirely different words.
    const wrong = reference
      .split(' ')
      .map((word) => 'كلمة'.repeat(1) + word.length.toString().replace(/[0-9]/g, (d) => 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'[Number(d)]))
      .join(' ');
    const result = compareSpeech({ reference, hypothesis: wrong });
    expect(result.verdict).toBe('mismatch');
    expect(result.wer).toBeGreaterThan(0.9);
  });

  it('says so instead of judging when there is nothing to compare', () => {
    expect(compareSpeech({ reference: 'كلام', hypothesis: 'كلام' }).verdict).toBe('unchecked');
    expect(compareSpeech({ reference: ' '.repeat(3) + 'كلمة '.repeat(MIN_REF_WORDS), hypothesis: '' }).verdict).toBe(
      'unchecked'
    );
    expect(
      compareSpeech({
        reference: 'هذا نص طويل بما يكفي للمقارنة مع الصوت المسموع في الملف',
        hypothesis: 'هذا نص طويل بما يكفي للمقارنة مع الصوت المسموع في الملف',
        silenceRatio: 0.9
      }).verdict
    ).toBe('unchecked');
  });

  it('marks a matching transcript as a match and an unrelated one as a mismatch', () => {
    const reference = 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس والأسعار كانت أرخص من الأسبوع اللي فات';
    expect(compareSpeech({ reference, hypothesis: reference }).verdict).toBe('match');
    const mismatch = compareSpeech({ reference, hypothesis: 'الاجتماع اتأجل للاسبوع الجاي والقرار محتاج تفكير' });
    expect(mismatch.verdict).toBe('mismatch');
  });
});

describe('the speech result inside an audio row', () => {
  const wav = (seconds: number) => {
    const sampleRate = 16000;
    const samples = Math.round(seconds * sampleRate);
    const data = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i += 1) data.writeInt16LE(Math.round(Math.sin(i / 12) * 6000), i * 2);
    const header = Buffer.alloc(44);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(36 + data.length, 4);
    header.write('WAVE', 8, 'ascii');
    header.write('fmt ', 12, 'ascii');
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36, 'ascii');
    header.writeUInt32LE(data.length, 40);
    return Buffer.concat([header, data]);
  };

  const transcript = 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس والأسعار كانت أرخص من الأسبوع اللي فات';

  it('costs 15 points and fails the row when the speech says something else', () => {
    const { findings, metrics } = analyzeAudio({
      fileName: 'a.wav',
      text: transcript,
      bytes: wav(8),
      speech: { hypothesis: 'الكلام اللي في الملف بيحكي عن حاجة تانية خالص وملهوش علاقة بالنص المكتوب' }
    });
    const finding = findings.find((f) => f.code === 'audio.speech_mismatch');
    expect(finding?.points).toBe(15);
    expect(finding?.severity).toBe('major');
    expect(metrics.speech?.verdict).toBe('mismatch');
  });

  it('leaves a matching row alone and records the numbers', () => {
    const { findings, metrics } = analyzeAudio({
      fileName: 'a.wav',
      text: transcript,
      bytes: wav(8),
      speech: { hypothesis: transcript }
    });
    expect(findings.some((f) => f.code.startsWith('audio.speech'))).toBe(false);
    expect(metrics.speech).toMatchObject({ verdict: 'match', wer: 0 });
  });

  it('counts the speech outcomes in the batch summary', () => {
    const rows = analyzeBatch(
      [
        { text: transcript, fileName: 'a.wav', bytes: wav(8), speech: { hypothesis: transcript } },
        {
          text: transcript,
          fileName: 'b.wav',
          bytes: wav(8),
          speech: { hypothesis: 'حاجة تانية خالص ملهاش علاقة بالكلام المكتوب في النص ده أصلاً' }
        },
        { text: transcript, fileName: 'c.wav', bytes: wav(8) }
      ],
      'audio',
      '3 ملفات'
    );
    expect(rows.summary.audio?.speech).toEqual({ checked: 2, matched: 1, uncertain: 0, mismatch: 1, unchecked: 1 });
    expect(summarize(rows.rows, 'audio').audio?.speech.mismatch).toBe(1);
  });
});
