import { NextResponse } from 'next/server';
import { denyUnlessAllowed } from '@/lib/access';
import { getBatchRowsForExport } from '@/lib/repo';
import { toCsv } from '@/lib/csv';
import { EXPORT_COLUMNS, selectExportRows, toExportRecord } from '@/lib/exportRows';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const search = new URL(request.url).searchParams;
  const format = search.get('format') === 'csv' ? 'csv' : 'json';
  const scope = search.get('scope') === 'fail' ? 'fail' : 'all';
  const includeExcluded = search.get('include_excluded') === '1';
  const denied = await denyUnlessAllowed(id, 'read');
  if (denied) return denied;
  const stored = await getBatchRowsForExport(id);
  if (!stored) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
  const batch = { ...stored.meta, rows: stored.rows };

  const selected = selectExportRows(batch.rows, { scope, includeExcluded });
  const rows = selected.map(toExportRecord);
  // The count travels with the file so a missing row is visible instead of silent.
  const exportedRows = { 'x-mizan-rows': String(selected.length), 'x-mizan-stored-rows': String(batch.rows.length) };

  if (format === 'csv') {
    const csv = toCsv(rows, EXPORT_COLUMNS);
    return new NextResponse(csv, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="mizan-${id}${scope === 'fail' ? '-failures' : ''}.csv"`,
        ...exportedRows
      }
    });
  }

  const payload = {
    batch: {
      id: batch.id,
      createdAt: batch.createdAt,
      kind: batch.kind,
      sourceName: batch.sourceName,
      summary: batch.summary
    },
    rows: selected,
    scope
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="mizan-${id}.json"`
    }
  });
}
