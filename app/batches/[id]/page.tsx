import Link from 'next/link';
import { notFound } from 'next/navigation';
import { checkBatchAccess } from '@/lib/access';
import { getBatchMeta, getBatchRows } from '@/lib/repo';
import { VerdictBadge, SeverityChip } from '@/components/ScoreRing';
import { BatchModeSwitch } from '@/components/BatchModeSwitch';
import { checkLabel, dialectLabel, severityLabel } from '@/lib/labels';
import { speechSummary } from '@/lib/speech';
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
          <Link href="/" className="text-xs text-sand-500 hover:text-sand-100">
            ← الرئيسية
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-[26px] font-bold leading-tight tracking-tight">تقرير الدفعة</h1>
          </div>
          <p className="mt-1.5 text-xs text-sand-400" dir="auto">
            {batch.sourceName} · {batch.kind === 'audio' ? 'صوت وترانسكريبت' : 'نصوص'} ·{' '}
            {new Date(batch.createdAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/api/batches/${batch.id}/export?format=csv`} className="btn-primary text-xs">
            تصدير CSV
          </a>
          <a href={`/api/batches/${batch.id}/report`} className="btn-ghost text-xs">
            تقرير PDF
          </a>
          <a href={`/api/batches/${batch.id}/export?format=json`} className="btn-ghost text-xs">
            تصدير JSON
          </a>
          <Link href={`/batches/${batch.id}/explorer`} className="btn-ghost text-xs">
            مستكشف البيانات
          </Link>
          <a href={`/api/batches/${batch.id}/export?format=csv&scope=fail`} className="btn-ghost text-xs">
            CSV للراسب بس
          </a>
          <DeleteBatchButton batchId={batch.id} />
        </div>
      </div>

      {batch.skippedRows > 0 ? (
        <div className="card border-amber-400/30 p-3 text-xs leading-6 text-amber-200">
          اتخطّى {batch.skippedRows} سطر من الملف قبل الفحص{batch.skippedNote ? ` (${batch.skippedNote})` : ''}. باقي
          السطور اتفحصت عادي.
        </div>
      ) : null}

      {batch.kind === 'text' ? (
        <BatchModeSwitch batchId={batch.id} mode={batch.mode} />
      ) : null}

      {batch.statsState === 'recomputing' ? (
        <div className="card border-amber-400/30 p-3">
          <StatsUpdating batchId={batch.id} />
        </div>
      ) : null}

      <section className={`kpi-strip grid grid-cols-2 lg:grid-cols-4 ${batch.statsState === 'recomputing' ? 'opacity-50' : ''}`}>
        <div className="kpi">
          <p className="text-xs text-sand-500">نسبة النجاح</p>
          <p className="num mt-1 text-[26px] font-bold leading-none text-mint-400">{summary.passRate.toFixed(1)}%</p>
          <p className="num mt-1 text-[11px] text-sand-500">
            {summary.pass} ناجح · {summary.review ?? 0} مراجعة · {summary.fail} راسب
          </p>
        </div>
        <div className="kpi">
          <p className="text-xs text-sand-500">متوسط الدرجة</p>
          <p className="num mt-1 text-[26px] font-bold leading-none">{summary.avgScore}</p>
          <p className="num mt-1 text-[11px] text-sand-500">الوسيط {summary.medianScore} / 100</p>
        </div>
        <div className="kpi">
          <p className="text-xs text-sand-500">أسطر شبه مكررة</p>
          <p className="num mt-1 text-[26px] font-bold leading-none">{summary.duplicates.rows}</p>
          <p className="mt-1 text-[11px] text-sand-500">جوّه نفس الدفعة</p>
        </div>
        <div className="kpi">
          <p className="text-xs text-sand-500">طول الأسطر</p>
          <p className="num mt-1 text-[26px] font-bold leading-none">{summary.length.median}</p>
          <p className="mt-1 text-[11px] text-sand-500">
            من {summary.length.min} إلى {summary.length.max} حرف
          </p>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="card p-4 sm:p-5">
          <h2 className="mb-1 text-sm font-bold">أكتر أسباب الرسوب</h2>
          {summary.topReasons.length === 0 ? (
            <p className="text-sm text-sand-400">مفيش أي فلاج في الدفعة دي.</p>
          ) : (
            <ul>
              {summary.topReasons.map((reason) => (
                <li key={reason.code} className="reason-row">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm">{reason.label}</span>
                    <span className="num text-xs text-sand-400">{reason.count} سطر</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <SeverityChip severity={reason.severity}>{severityLabel(reason.severity)}</SeverityChip>
                    <Link
                      href={pageHref(base, { verdict: 'all', check: reason.code })}
                      className="code-inline hover:text-mint-400"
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

        <div className="card p-4 sm:p-5">
          <h2 className="mb-3 text-sm font-bold">توزيع الفحوصات</h2>
          <ul className="space-y-2">
            {summary.checks.map((item) => {
              const share = summary.total ? Math.round((item.flagged / summary.total) * 100) : 0;
              return (
                <li key={item.check} className="checkrow text-xs">
                  <Link
                    href={pageHref(base, { verdict: 'all', check: item.check })}
                    className="truncate text-sand-400 hover:text-mint-400"
                    title={item.check}
                  >
                    {checkLabel(item.check)}
                  </Link>
                  <span className="checkbar h-1.5 overflow-hidden rounded-full bg-[#EDE5D4]">
                    <span className="block h-full rounded-full bg-mint-500" style={{ width: `${share}%` }} />
                  </span>
                  <span className="num text-left text-sand-400">{item.flagged}</span>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {summary.dialects.map((d) => (
              <span key={d.lean} className="chip">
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
                مطابقة الكلام: {summary.audio.speech.matched} مطابق · {summary.audio.speech.uncertain} محتاج مراجعة ·{' '}
                {summary.audio.speech.mismatch} مش مطابق · {summary.audio.speech.unchecked} مش متحقق
              </p>
              <p className="text-sand-500">
                «مش متحقق» يعني التفريغ المحلي ماشتغلش على الملف أو الكلام فيه قليل جدًا للمقارنة، فالسطر مالوش حكم على
                المطابقة. الدفعة بتفصل تلات حاجات: فحص النص، قياسات الصوت الأصلية، ومطابقة الكلام بالنص. تصحيح النص
                بيعيد فحص النص بس، والصوت مش بيتقاس تاني.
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
                    : 'border-[#E2DACA] bg-[#F5EFE1] text-sand-400 hover:text-sand-100'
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
          <div>
            {rows.map((row) => {
              const current = effectiveRow(row);
              return (
              <article
                key={row.index}
                id={`row-${row.index + 1}`}
                className={`rowline ${row.excluded ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex shrink-0 items-baseline gap-0.5 pt-0.5">
                    <span className="num text-lg font-bold leading-none">{current.score}</span>
                    <span className="text-[10px] text-sand-500">/100</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="num text-[11px] text-sand-500">سطر {row.index + 1}</span>
                      <VerdictBadge verdict={current.verdict} />
                      {row.audioFileName && (
                        <span className="chip border-[#DCD3BE] bg-[#F1EAD9] text-sand-300" dir="ltr">
                          {row.audioFileName}
                        </span>
                      )}
                      <span className="chip border-[#E2DACA] bg-[#F5EFE1] text-sand-400">
                        لهجة: {dialectLabel(row.metrics.dialect.lean)} · ثقة {Math.round(row.metrics.dialect.confidence * 100)}%
                      </span>
                      {typeof row.metrics.audio?.charsPerSecond === 'number' && (
                        <span className="num chip border-[#E2DACA] bg-[#F5EFE1] text-sand-400">
                          {row.metrics.audio.charsPerSecond} حرف/ث
                        </span>
                      )}
                      {typeof row.metrics.audio?.silenceRatio === 'number' && (
                        <span className="num chip border-[#E2DACA] bg-[#F5EFE1] text-sand-400">
                          سكوت {Math.round(row.metrics.audio.silenceRatio * 100)}%
                        </span>
                      )}
                      {row.metrics.audio?.speech && (
                        <span
                          className={`chip ${
                            row.metrics.audio.speech.verdict === 'mismatch'
                              ? 'border-red-500/40 bg-red-500/10 text-red-300'
                              : row.metrics.audio.speech.verdict === 'match'
                                ? 'border-mint-500/40 bg-mint-500/10 text-mint-300'
                                : 'border-[#E2DACA] bg-[#F5EFE1] text-sand-400'
                          }`}
                        >
                          {speechSummary(row.metrics.audio.speech)}
                        </span>
                      )}
                      {row.correctedText ? <span className="chip border-mint-500/40 text-mint-400">مصحّح</span> : null}
                      {row.excluded ? <span className="chip border-[#CFC3A8] text-sand-300">مستبعد</span> : null}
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
                          <li key={`${finding.code}-${i}`} className="rounded-lg bg-[#F7F2E6] px-2.5 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <SeverityChip severity={finding.severity}>{severityLabel(finding.severity)}</SeverityChip>
                              <code className="code-inline">{finding.code}</code>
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
                    ) : null}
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
