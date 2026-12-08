import { describe, expect, it } from 'vitest';
import { isAudioName, isTranscriptName, pairAudioWithTranscripts, stemOf } from '../lib/pairing';

describe('audio to transcript pairing', () => {
  it('recognises audio and transcript file types', () => {
    expect(isAudioName('a/b/c.WAV')).toBe(true);
    expect(isAudioName('clip.m4a')).toBe(true);
    expect(isAudioName('notes.txt')).toBe(false);
    expect(isTranscriptName('notes.TXT')).toBe(true);
    expect(isTranscriptName('rows.csv')).toBe(true);
    expect(isTranscriptName('clip.mp3')).toBe(false);
  });

  it('strips folders, extensions and case from the stem', () => {
    expect(stemOf('voices/part 01.WAV')).toBe('part 01');
    expect(stemOf('part 01.txt')).toBe('part 01');
    expect(stemOf('no-extension')).toBe('no-extension');
  });

  it('pairs by file name and reports what is missing', () => {
    const result = pairAudioWithTranscripts({
      audio: ['voices/part 01.wav', 'voices/part 02.mp3', 'voices/part 03.wav'],
      transcripts: [
        { name: 'part 01.txt', text: 'الأول' },
        { name: 'PART 02.txt', text: 'التاني' },
        { name: 'notes.txt', text: 'مش تبع حاجة' }
      ]
    });
    expect(result.pairs.map((p) => p.transcript)).toEqual(['part 01.txt', 'PART 02.txt', null]);
    expect(result.pairs[1].text).toBe('التاني');
    expect(result.missing).toEqual(['voices/part 03.wav']);
    expect(result.unusedTranscripts).toEqual(['notes.txt']);
  });

  it('keeps the first transcript when two share a name and says which was ignored', () => {
    const result = pairAudioWithTranscripts({
      audio: ['a.wav'],
      transcripts: [
        { name: 'a.txt', text: 'الأول' },
        { name: 'copy/a.txt', text: 'التاني' }
      ]
    });
    expect(result.pairs[0].text).toBe('الأول');
    expect(result.duplicateTranscripts).toEqual(['copy/a.txt']);
  });

  it('handles a folder with no transcripts at all', () => {
    const result = pairAudioWithTranscripts({ audio: ['a.wav', 'b.wav'], transcripts: [] });
    expect(result.missing).toEqual(['a.wav', 'b.wav']);
    expect(result.pairs.every((p) => p.text === null)).toBe(true);
  });
});
