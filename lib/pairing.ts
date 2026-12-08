export const AUDIO_EXTENSIONS = ['.wav', '.mp3', '.ogg', '.opus', '.flac', '.m4a', '.mp4', '.aac'];
export const TRANSCRIPT_EXTENSIONS = ['.txt', '.md', '.csv'];

export function extensionOf(name: string): string {
  const base = name.split('/').pop() || name;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : '';
}

export function isAudioName(name: string): boolean {
  return AUDIO_EXTENSIONS.includes(extensionOf(name));
}

export function isTranscriptName(name: string): boolean {
  return TRANSCRIPT_EXTENSIONS.includes(extensionOf(name));
}

/** `voices/part 01.WAV` -> `part 01`, so folder prefixes and case do not break matching. */
export function stemOf(name: string): string {
  const base = (name.split('/').pop() || name).trim();
  const dot = base.lastIndexOf('.');
  return (dot > 0 ? base.slice(0, dot) : base).toLowerCase();
}

export interface PairInput {
  audio: string[];
  transcripts: { name: string; text: string }[];
}

export interface PairResult {
  pairs: { audio: string; transcript: string | null; text: string | null }[];
  missing: string[];
  unusedTranscripts: string[];
  duplicateTranscripts: string[];
}

/** Matches each audio file to the transcript that shares its file name, ignoring folders and case. */
export function pairAudioWithTranscripts({ audio, transcripts }: PairInput): PairResult {
  const byStem = new Map<string, { name: string; text: string }>();
  const duplicateTranscripts: string[] = [];
  for (const item of transcripts) {
    const stem = stemOf(item.name);
    if (byStem.has(stem)) {
      duplicateTranscripts.push(item.name);
      continue;
    }
    byStem.set(stem, item);
  }

  const used = new Set<string>();
  const pairs = audio.map((name) => {
    const stem = stemOf(name);
    const match = byStem.get(stem) || null;
    if (match) used.add(stem);
    return { audio: name, transcript: match ? match.name : null, text: match ? match.text : null };
  });

  const unusedTranscripts = [...byStem.entries()].filter(([stem]) => !used.has(stem)).map(([, item]) => item.name);
  const missing = pairs.filter((p) => !p.transcript).map((p) => p.audio);
  return { pairs, missing, unusedTranscripts, duplicateTranscripts };
}
