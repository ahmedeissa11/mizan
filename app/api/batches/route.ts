import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { extractTextsFromCsv, extractTextsFromJsonl, extractTextsFromLines } from '@/lib/csv';
import { createTextJob, listBatches } from '@/lib/repo';
import { getCurrentUser } from '@/lib/auth';
import { grantEditToken } from '@/lib/access';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_ROWS = 20000;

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

/** One text file per batch: CSV, JSONL or one row per line. */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const form = await request.formData();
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
    if (!content.trim()) {
      return NextResponse.json({ error: 'الملف فاضي: مفيش أي سطر نفحصه.' }, { status: 400 });
    }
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
  } catch (error) {
    return serverError('batches', error);
  }
}
