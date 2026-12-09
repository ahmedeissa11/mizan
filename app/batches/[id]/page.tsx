import Link from 'next/link';
import { notFound } from 'next/navigation';
import { checkBatchAccess } from '@/lib/access';
import { getBatchMeta, getBatchRows } from '@/lib/repo';
import { ScoreRing, VerdictBadge, SeverityChip } from '@/components/ScoreRing';
import { BatchModeSwitch } from '@/components/BatchModeSwitch';
import { checkLabel, dialectLabel, severityLabel } from '@/lib/labels';
import { ProcessingView } from '@/components/ProcessingView';
import { AudioLayers } from '@/components/AudioLayers';
import { DeleteBatchButton } from '@/components/DeleteButton';
import { StatsUpdating } from '@/components/StatsUpdating';
import { effectiveRow } from '@/lib/aggregate';
import { pageHref, pageInfo, pageOfIndex, parseCheckFilter, parseVerdictFilter } from '@/lib/paging';

export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export default async function BatchPage({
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

  if (batch.status !== 'ready' || !batch.summary) {
    return (
      <ProcessingView
        id={batch.id}
        processed={batch.processedRows}
        total={batch.totalRows || batch.rowCount}
        status={batch.status === 'failed' ? 'failed' : 'processing'}
        error={batch.error}
      />
    );
  }

  const summary = batch.summary;
  const verdict = parseVerdictFilter(first(sp.verdict));
  const check = parseCheckFilter(first(sp.check));
  const requestedPage = Number(first(sp.page) ?? 1) || 1;
  const base = `/batches/${batch.id}`;

  const counted = await getBatchRows(batch.id, {
    offset: 0,
    limit: 0,
    verdict: verdict === 'all' ? undefined : verdict,
    check
  });
  const info = pageInfo(counted.total, requestedPage);
  const { rows } = info.limit
    ? await getBatchRows(batch.id, {
        offset: info.offset,
        limit: info.limit,
        verdict: verdict === 'all' ? undefined : verdict,
        check
      })
    : { rows: [] };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/" className="text-xs text-sand-500 hover:text-white">
            ← الرئيسية
          </Link>
          <h1 className="mt-1 text-2xl font-bold">تقرير الدفعة</h1>
          <p className="mt-1 text-xs text-sand-400" dir="auto">
            {batch.sourceName} · {batch.kind === 'audio' ? 'صوت وترانسكريبت' : 'نصوص'} ·{' '}
            {new Date(batch.createdAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/batches/${batch.id}/explorer`} className="btn-ghost text-xs">
            مستكشف البيانات
          </Link>
          <a href={`/api/batches/${batch.id}/report`} className="btn-ghost text-xs">
            تقرير PDF
          </a>
          <a href={`/api/batches/${batch.id}/export?format=csv`} className="btn-ghost text-xs">
            تصدير CSV
          </a>
          <a href={`/api/batches/${batch.id}/export?format=csv&scope=fail`} className="btn-ghost text-xs">
            CSV للراسب بس
          </a>
          <a href={`/api/batches/${batch.id}/export?format=json`} className="btn-ghost text-xs">
            تصدير JSON
          </a>
          {batch.isDemo ? null : <DeleteBatchButton batchId={batch.id} />}
        </div>
      </div>

      {batch.skippedRows > 0 ? (
        <div className="card border-amber-400/30 p-3 text-xs leading-6 text-amber-200">
          اتخطّى {batch.skippedRows} سطر من الملف قبل الفحص{batch.skippedNote ? ` (${batch.skippedNote})` : ''}. باقي
          السطور اتفحصت عادي.
        </div>
      ) : null}

      {batch.kind === 'text' && !batch.isDemo ? (
        <BatchModeSwitch batchId={batch.id} mode={batch.mode} />
      ) : null}

      {batch.statsState === 'recomputing' ? (
        <div className="card border-amber-400/30 p-3">
          <StatsUpdating batchId={batch.id} />
        </div>
      ) : null}

      <section className={`grid grid-cols-2 gap-3 lg:grid-cols-4 ${batch.statsState === 'recomputing' ? 'opacity-50' : ''}`}>
        <div className="card p-4">
          <p className="text-xs text-sand-500">نسبة النجاح</p>
          <p className="num mt-1 text-2xl font-bold text-mint-400">{summary.passRate.toFixed(1)}%</p>
          <p className="num mt-0.5 text-[11px] text-sand-500">
            {summary.pass} ناجح · {summary.review ?? 0} مراجعة · {summary.fail} راسب
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-sand-500">متوسط الدرجة</p>
          <p className="num mt-1 text-2xl font-bold">{summary.avgScore}</p>
          <p className="num mt-0.5 text-[11px] text-sand-500">الوسيط {summary.medianScore} / 100</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-sand-500">أسطر شبه مكررة</p>
          <p className="num mt-1 text-2xl font-bold">{summary.duplicates.rows}</p>
          <p className="mt-0.5 text-[11px] text-sand-500">جوّه نفس الدفعة</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-sand-500">طول الأسطر</p>
          <p className="num mt-1 text-2xl font-bold">{summary.length.median}</p>
          <p className="num mt-0.5 text-[11px] text-sand-500">
            وسيط الحروف · من {summary.length.min} لـ {summary.length.max}
          </p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-bold">أكتر أسباب الرسوب</h2>
          {summary.topReasons.length === 0 ? (
            <p className="text-sm text-sand-400">مفيش أي فلاج في الدفعة دي.</p>
          ) : (
            <ul className="space-y-2">
              {summary.topReasons.map((reason) => (
                <li key={reason.code} className="rounded-xl border border-white/10 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm">{reason.label}</span>
                    <span className="num text-xs text-sand-400">{reason.count} سطر</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <SeverityChip severity={reason.severity}>{severityLabel(reason.severity)}</SeverityChip>
                    <Link
                      href={pageHref(base, { verdict: 'all', check: reason.code })}
                      className="text-[11px] text-sand-500 hover:text-mint-400"
                      dir="ltr"
                    >
                      {reason.code}
                    </Link>
                    {reason.samples.map((sample) => (
                      <a
                        key={sample}
                        href={`${pageHref(base, { page: pageOfIndex(sample) })}#row-${sample + 1}`}
                        className="text-[11px] text-mint-400 hover:underline"
                      >
                        سطر {sample + 1}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-4">
          <h2 className="mb-3 text-sm font-bold">توزيع الفحوصات</h2>
          <ul className="space-y-1.5">
            {summary.checks.map((item) => {
              const share = summary.total ? Math.round((item.flagged / summary.total) * 100) : 0;
              return (
                <li key={item.check} className="flex items-center gap-2 text-xs">
                  <Link
                    href={pageHref(base, { verdict: 'all', check: item.check })}
                    className="w-24 shrink-0 text-sand-400 hover:text-mint-400"
                    title={item.check}
                  >
                    {checkLabel(item.check)}
                  </Link>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <span className="block h-full rounded-full bg-mint-500" style={{ width: `${share}%` }} />
                  </span>
                  <span className="num w-14 shrink-0 text-left text-sand-400">{item.flagged}</span>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {summary.dialects.map((d) => (
              <span key={d.lean} className="chip border-white/15 bg-white/5 text-sand-300">
                {dialectLabel(d.lean)}: {d.rows}
              </span>
            ))}
          </div>
          {summary.audio && (
            <div className="mt-3 space-y-1 text-[11px] leading-5 text-sand-500">
              <p>
                صوت: {summary.audio.rows} ملف · نسبة السكوت مقاسة في {summary.audio.measuredSilence} · مفلاج{' '}
                {summary.audio.flagged}
              </p>
              <p className="text-sand-400">
                الدفعة دي بتفصل تلات حاجات: فحص النص، قياسات الصوت الأصلية، وتطابق النص مع الصوت. تصحيح النص بيعيد فحص
                النص بس، والصوت مش بيتقاس تاني.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3" id="rows">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">
            الأسطر{' '}
            <span className="num text-xs font-normal text-sand-500">
              {info.from}–{info.to} من {counted.total}
              {counted.total !== summary.total ? ` (فلتر من ${summary.total})` : ''}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(
              [
                ['all', 'الكل'],
                ['fail', 'الراسب'],
                ['pass', 'الناجح']
              ] as const
            ).map(([value, label]) => (
              <Link
                key={value}
                href={pageHref(base, { verdict: value, check })}
                className={`chip ${
                  verdict === value
                    ? 'border-mint-500/60 bg-mint-500/15 text-mint-300'
                    : 'border-white/10 bg-white/[0.03] text-sand-400 hover:text-white'
                }`}
              >
                {label}
              </Link>
            ))}
            {check && (
              <Link
                href={pageHref(base, { verdict })}
                className="chip border-amber-400/40 bg-amber-400/10 text-amber-200"
                dir="ltr"
              >
                {check} ✕
              </Link>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="card p-5 text-sm text-sand-400">مفيش أسطر بالفلتر ده.</p>
        ) : (
          <div className="space-y-2">
            {rows.map((row) => {
              const current = effectiveRow(row);
              return (
              <article
                key={row.index}
                id={`row-${row.index + 1}`}
                className={`card p-3.5 sm:p-4 ${row.excluded ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <ScoreRing score={current.score} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="num text-[11px] text-sand-500">سطر {row.index + 1}</span>
                      <VerdictBadge verdict={current.verdict} />
                      {row.audioFileName && (
                        <span className="chip border-white/15 bg-white/5 text-sand-300" dir="ltr">
                          {row.audioFileName}
                        </span>
                      )}
                      <span className="chip border-white/10 bg-white/[0.03] text-sand-400">
                        لهجة: {dialectLabel(row.metrics.dialect.lean)} · ثقة {Math.round(row.metrics.dialect.confidence * 100)}%
                      </span>
                      {typeof row.metrics.audio?.charsPerSecond === 'number' && (
                        <span className="num chip border-white/10 bg-white/[0.03] text-sand-400">
                          {row.metrics.audio.charsPerSecond} حرف/ث
                        </span>
                      )}
                      {typeof row.metrics.audio?.silenceRatio === 'number' && (
                        <span className="num chip border-white/10 bg-white/[0.03] text-sand-400">
                          سكوت {Math.round(row.metrics.audio.silenceRatio * 100)}%
                        </span>
                      )}
                      {row.correctedText ? <span className="chip border-mint-500/40 text-mint-400">مصحّح</span> : null}
                      {row.excluded ? <span className="chip border-white/20 text-sand-300">مستبعد</span> : null}
                    </div>
                    {row.correctedText ? (
                      <div className="mt-2 space-y-1">
                        {row.text ? (
                          <p className="whitespace-pre-wrap break-words text-xs leading-6 text-sand-500 line-through">{row.text}</p>
                        ) : null}
                        <p className="whitespace-pre-wrap break-words text-sm leading-7 text-mint-300" dir="auto">
                          {row.correctedText}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-sand-100">{row.text}</p>
                    )}

                    <AudioLayers row={row} />

                    {current.findings.length > 0 ? (
                      <ul className="mt-2 space-y-1.5">
                        {current.findings.map((finding, i) => (
                          <li key={`${finding.code}-${i}`} className="rounded-lg border border-white/10 bg-white/[0.02] p-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <SeverityChip severity={finding.severity}>{severityLabel(finding.severity)}</SeverityChip>
                              <span className="text-[11px] text-sand-500" dir="ltr">
                                {finding.code}
                              </span>
                              {finding.points > 0 && <span className="num text-[11px] text-red-300">-{finding.points}</span>}
                            </div>
                            <p className="mt-1 text-xs leading-6 text-sand-300">{finding.message}</p>
                            {finding.span && (
                              <p className="mt-1 truncate rounded bg-ink-900 px-2 py-1 text-[11px] text-amber-300" dir="auto">
                                «{finding.span.text}»
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-mint-400">مفيش أي ملاحظة: السطر نضيف حسب الفحوصات السبعة.</p>
                    )}
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}

        {info.pages > 1 && (
          <nav className="flex items-center justify-between gap-2 pt-1 text-xs">
            {info.page > 1 ? (
              <Link href={pageHref(base, { page: info.page - 1, verdict, check })} className="btn-ghost">
                ← اللي قبل
              </Link>
            ) : (
              <span />
            )}
            <span className="num text-sand-500">
              صفحة {info.page} من {info.pages}
            </span>
            {info.page < info.pages ? (
              <Link href={pageHref(base, { page: info.page + 1, verdict, check })} className="btn-ghost">
                اللي بعده →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
