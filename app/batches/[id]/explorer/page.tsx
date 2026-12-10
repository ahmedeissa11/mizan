import Link from 'next/link';
import { notFound } from 'next/navigation';
import { checkBatchAccess } from '@/lib/access';
import { getBatch, getBatchMeta, getBatchRows } from '@/lib/repo';
import { aggregate } from '@/lib/aggregate';
import { pageHref, pageInfo, parseCheckFilter, parseVerdictFilter, type VerdictFilter } from '@/lib/paging';
import { reasonLabel } from '@/lib/checks/score';
import { RowExplorer, type ExplorerRow } from '@/components/RowExplorer';

export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const fmt = (n: number) => n.toLocaleString('en-US');

export default async function ExplorerPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const batch = await getBatchMeta(id).catch(() => null);
  if (!batch) notFound();
  if ((await checkBatchAccess(batch.id, 'read')) !== 'ok') notFound();

  const verdict = parseVerdictFilter(first(sp.verdict));
  const check = parseCheckFilter(first(sp.check));
  const requestedPage = Number(first(sp.page) ?? 1) || 1;
  const base = `/batches/${batch.id}/explorer`;

  const counted = await getBatchRows(batch.id, {
    offset: 0,
    limit: 0,
    verdict: verdict === 'all' ? undefined : verdict,
    check
  });
  const info = pageInfo(counted.total, requestedPage);
  const { rows } = await getBatchRows(batch.id, {
    offset: info.offset,
    limit: info.limit,
    verdict: verdict === 'all' ? undefined : verdict,
    check
  });

  const full = await getBatch(batch.id).catch(() => null);
  const after = aggregate(full?.rows ?? []);
  const originalPass = full?.rows.length
    ? (full.rows.filter((row) => row.verdict === 'pass').length / full.rows.length) * 100
    : 0;
  const batchSummary = {
    rows: after.rows,
    pass: after.pass,
    review: after.review,
    fail: after.fail,
    excluded: after.excluded,
    passRate: Math.round(after.acceptance * 10) / 10
  };

  const toReasons = (findings: { code: string; severity: string }[]): ExplorerRow['reasons'] =>
    findings.map((finding) => ({
      code: finding.code,
      label: reasonLabel(finding.code),
      severity: finding.severity
    }));

  const explorerRows: ExplorerRow[] = rows.map((row) => ({
    index: row.index,
    text: row.text,
    correctedText: row.correctedText ?? null,
    score: row.score,
    verdict: row.verdict,
    reasons: toReasons(row.findings),
    rescore: row.rescoreVerdict
      ? {
          score: row.rescoreScore ?? row.score,
          verdict: row.rescoreVerdict,
          reasons: toReasons(row.rescoreFindings ?? [])
        }
      : null,
    excluded: Boolean(row.excluded),
    audio: row.metrics.audio
      ? {
          durationSec: row.metrics.audio.durationSec,
          silenceRatio: row.metrics.audio.silenceRatio,
          charsPerSecond: row.metrics.audio.charsPerSecond,
          speech: row.metrics.audio.speech
        }
      : null,
    audioReasons: toReasons(row.findings.filter((finding) => finding.check === 'audio'))
  }));

  const tabs: { key: VerdictFilter; label: string }[] = [
    { key: 'all', label: 'كل السطور' },
    { key: 'fail', label: 'راسبة' },
    { key: 'review', label: 'مراجعة بشرية' },
    { key: 'pass', label: 'عدّت' }
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/batches/${batch.id}`} className="text-xs text-sand-500 hover:text-sand-100">
            ← تقرير الدفعة
          </Link>
          <h1 className="mt-1 text-2xl font-bold">مستكشف البيانات</h1>
          <p className="mt-1 text-xs text-sand-400" dir="auto">
            {batch.sourceName} · {fmt(counted.total)} سطر مطابق للفلتر
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/batches/${batch.id}/report`} className="btn-ghost text-xs">
            تقرير PDF
          </a>
          <a href={`/api/batches/${batch.id}/export?format=csv`} className="btn-ghost text-xs">
            تصدير CSV
          </a>
        </div>
      </div>

      {after.changed || after.excluded ? (
        <div className="card flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-[11px] text-sand-300">
          <span>
            قبل المراجعة: <span className="metric text-sand-100">{originalPass.toFixed(1)}%</span> قبول
          </span>
          <span>
            بعد المراجعة: <span className="metric text-mint-400">{after.acceptance.toFixed(1)}%</span> قبول
          </span>
          <span>
            اتغيّر حكمه: <span className="metric text-sand-100">{after.changed}</span> سطر
          </span>
          <span>
            مستبعد: <span className="metric text-sand-100">{after.excluded}</span> سطر
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((tab) => {
          const active = verdict === tab.key;
          return (
            <Link
              key={tab.key}
              href={pageHref(base, { verdict: tab.key, check })}
              className={`chip ${active ? 'border-mint-500/50 bg-mint-500/10 text-mint-400' : 'border-[#E2DACA] text-sand-300'}`}
            >
              {tab.label}
            </Link>
          );
        })}
        {check ? (
          <Link href={pageHref(base, { verdict, check: null })} className="chip border-[#E2DACA] text-sand-300">
            فلتر: {reasonLabel(check)} ✕
          </Link>
        ) : null}
      </div>

      {explorerRows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-sand-300">مفيش سطور مطابقة للفلتر ده.</div>
      ) : (
        <RowExplorer
        summary={batchSummary} batchId={batch.id} rows={explorerRows} />
      )}

      {info.pages > 1 ? (
        <div className="flex items-center justify-between text-xs text-sand-400">
          <span className="metric">
            {fmt(info.from)}–{fmt(info.to)} من {fmt(counted.total)}
          </span>
          <div className="flex gap-2">
            {info.page > 1 ? (
              <Link href={pageHref(base, { page: info.page - 1, verdict, check })} className="btn-ghost text-xs">
                السابق
              </Link>
            ) : null}
            {info.page < info.pages ? (
              <Link href={pageHref(base, { page: info.page + 1, verdict, check })} className="btn-ghost text-xs">
                التالي
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
