import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { analyzeBatch } from '@/lib/checks';
import { decodeAudio } from '@/lib/checks/audio';
import { extractTextsFromCsv, extractTextsFromJsonl, extractTextsFromLines } from '@/lib/csv';
import { createTextJob, listBatches, saveBatch } from '@/lib/repo';
import { getCurrentUser } from '@/lib/auth';
import { grantEditToken } from '@/lib/access';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_ROWS = 20000;
const MAX_AUDIO_FILES = 30;
const MAX_HYPOTHESIS_CHARS = 5000;

export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.get('ids');
  const list = (ids || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20);
  try {
    const user = await getCurrentUser().catch(() => null);
    const found = await listBatches(list);
    // Someone else's batch is never listed, even when its id is known.
    const visible = found.filter((b) => !b.ownerId || b.ownerId === user?.id);
    return NextResponse.json({ batches: visible });
  } catch (error) {
    return serverError('batches', error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const form = await request.formData();
    const kind = (form.get('kind') as string) === 'audio' ? 'audio' : 'text';

    if (kind === 'text') {
      const file = form.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'مفيش ملف مرفوع.' }, { status: 400 });
      }
      if (/\.(zip|rar|7z|gz)$/i.test(file.name)) {
        return NextResponse.json(
          { error: 'الملف اللي رفعته مضغوط (ZIP). فك الضغط الأول وارفع ملف الـCSV اللي جوّاه.' },
          { status: 400 }
        );
      }
      const content = await file.text();
      const isJsonl = /\.jsonl$/i.test(file.name) || (content.trim().startsWith('{') && content.includes('\n{'));
      // A .txt is one row per line; a comma in a sentence must not split it.
      const isPlainText = /\.txt$/i.test(file.name);
      const extracted = isJsonl
        ? extractTextsFromJsonl(content)
        : isPlainText
          ? extractTextsFromLines(content)
          : extractTextsFromCsv(content);
      if (extracted.problem) {
        return NextResponse.json({ error: extracted.problem }, { status: 400 });
      }
      if (extracted.texts.length === 0) {
        return NextResponse.json({ error: 'مقدرناش نلاقي عمود نص في الملف.' }, { status: 400 });
      }
      const texts = extracted.texts.slice(0, MAX_ROWS);
      const id = await createTextJob(texts, file.name, user?.id ?? null, {
        rows: extracted.skipped,
        note: extracted.skippedReason
      });
      const created = NextResponse.json(
        {
          id,
          status: 'processing',
          total: texts.length,
          processed: 0,
          truncated: extracted.texts.length > MAX_ROWS,
          skipped: extracted.skipped,
          skippedReason: extracted.skippedReason
        },
        { status: 201 }
      );
      if (!user) await grantEditToken(id, created);
      return created;
    }

    const audioFiles = form.getAll('audio').filter((f): f is File => f instanceof File);
    if (audioFiles.length === 0) {
      return NextResponse.json({ error: 'مفيش ملفات صوتية مرفوعة.' }, { status: 400 });
    }
    if (audioFiles.length > MAX_AUDIO_FILES) {
      return NextResponse.json({ error: `الحد الأقصى ${MAX_AUDIO_FILES} ملف صوتي في الدفعة.` }, { status: 400 });
    }

    let transcripts: { file: string; text: string }[] = [];
    const raw = form.get('transcripts');
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          transcripts = parsed
            .filter((t) => t && typeof t.file === 'string' && typeof t.text === 'string')
            .map((t) => ({ file: t.file, text: t.text }));
        }
      } catch {
        return NextResponse.json({ error: 'صيغة الترانسكريبتس مش JSON صالح.' }, { status: 400 });
      }
    }

    // The browser transcribes the files locally and sends what it heard, one entry per file.
    // A file without an entry is not a failure: the row says the comparison did not run.
    let heard: { file: string; hypothesis: string; model?: string }[] = [];
    const rawSpeech = form.get('speech');
    if (typeof rawSpeech === 'string' && rawSpeech.trim()) {
      try {
        const parsed = JSON.parse(rawSpeech);
        if (Array.isArray(parsed)) {
          heard = parsed
            .filter((entry) => entry && typeof entry.file === 'string' && typeof entry.hypothesis === 'string')
            .map((entry) => ({
              file: entry.file,
              hypothesis: entry.hypothesis.slice(0, MAX_HYPOTHESIS_CHARS),
              model: typeof entry.model === 'string' ? entry.model.slice(0, 120) : undefined
            }));
        }
      } catch {
        return NextResponse.json({ error: 'صيغة نتيجة التفريغ مش JSON صالح.' }, { status: 400 });
      }
    }

    const items = [];
    for (const file of audioFiles.slice(0, MAX_AUDIO_FILES)) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const match = transcripts.find((t) => t.file === file.name);
      const speech = heard.find((entry) => entry.file === file.name) ?? null;
      const pcm = await decodeAudio(bytes);
      items.push({ fileName: file.name, text: match ? match.text : '', bytes, pcm, speech });
    }

    const result = analyzeBatch(items, 'audio', `${audioFiles.length} ملف صوتي`);
    const id = await saveBatch(result, undefined, user?.id ?? null);
    const made = NextResponse.json({ id, status: 'ready', rowCount: result.summary.total, passRate: result.summary.passRate }, { status: 201 });
    if (!user) await grantEditToken(id, made);
    return made;
  } catch (error) {
    return serverError('batches', error);
  }
}
