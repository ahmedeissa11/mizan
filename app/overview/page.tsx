import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { ensureDemoBatch, getBatchMeta, listBatchesByOwner, reviewStats, type BatchRecord } from '@/lib/repo';
import { scoreBand } from '@/lib/scoreBands';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'لوحة التحكم — ميزان'
};

const fmt = (n: number) => n.toLocaleString('en-US');
const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;

interface Point {
  label: string;
  value: number;
}

/** Acceptance rate across the last batches. Time runs right to left, like the page. */
function Trend({ points }: { points: Point[] }) {
  const width = 620;
  const height = 150;
  const left = 34;
  const right = width - 10;
  const top = 12;
  const bottom = height - 26;
  const usable = right - left;
  const n = points.length;

  const x = (index: number) => (n === 1 ? (left + right) / 2 : right - (index * usable) / (n - 1));
  const y = (value: number) => bottom - (Math.max(0, Math.min(100, value)) / 100) * (bottom - top);

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(n - 1).toFixed(1)},${bottom} L${x(0).toFixed(1)},${bottom} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" role="img" aria-label="اتجاه نسبة القبول">
      {[0, 50, 100].map((tick) => (
        <g key={tick}>
          <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
          <text x={left - 8} y={y(tick) + 3.5} textAnchor="end" fontSize="9" fill="#8B9A97" className="metric">
            {tick}
          </text>
        </g>
      ))}
      {n > 1 ? (
        <>
          <path d={area} fill="rgba(16,185,129,0.10)" />
          <path d={line} fill="none" stroke="#10B981" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </>
      ) : (
        <line
          x1={left}
          x2={right}
          y1={y(points[0]?.value ?? 0)}
          y2={y(points[0]?.value ?? 0)}
          stroke="rgba(16,185,129,0.35)"
          strokeWidth="1.5"
          strokeDasharray="4 5"
        />
      )}
      {points.map((point, index) => (
        <circle key={point.label} cx={x(index)} cy={y(point.value)} r={n > 1 ? 3 : 4} fill="#10B981" />
      ))}
      {n === 1 ? (
        <text x={x(0)} y={y(points[0].value) - 12} textAnchor="middle" fontSize="10" fill="#34D399" className="metric">
          {pct(points[0].value)}
        </text>
      ) : null}
      <text x={right} y={height - 6} textAnchor="end" fontSize="9" fill="#8B9A97">
        الأقدم
      </text>
      <text x={left} y={height - 6} textAnchor="start" fontSize="9" fill="#8B9A97">
        الأحدث
      </text>
    </svg>
  );
}

const BAND_COLOR: Record<string, string> = { high: '#34D399', review: '#F5F7F6', low: '#F87171' };

function scoreTone(score: number) {
  const band = scoreBand(score);
  return { label: band.label, color: BAND_COLOR[band.key] ?? '#F5F7F6' };
}

/** The quality score is the hero object: the verdict is read before anything else. */
function ScoreHero({ score, rows, batches }: { score: number; rows: number; batches: number }) {
  const size = 132;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const tone = scoreTone(score);

  return (
    <div className="card rise flex flex-wrap items-center gap-5 p-5 sm:flex-nowrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" role="img" aria-label={`درجة الجودة ${score.toFixed(1)}`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#10B981"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <text
          x={size / 2}
          y={size / 2 + 9}
          textAnchor="middle"
          fontSize="30"
          fontWeight="600"
          fill="#F5F7F6"
          className="metric"
        >
          {score.toFixed(1)}
        </text>
      </svg>
      <div className="min-w-0">
        <p className="text-[11px] text-sand-500">درجة الجودة</p>
        <p className="mt-1 text-lg font-semibold" style={{ color: tone.color }}>
          {tone.label}
        </p>
        <p className="mt-1 text-[11px] leading-5 text-sand-400">
          متوسط درجة السطور، مرجّح بعدد سطور كل دفعة.
          <br />
          <span className="metric">{fmt(rows)}</span> سطر في <span className="metric">{fmt(batches)}</span> دفعة.
        </p>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  tone = 'default',
  delay = 0
}: {
  label: string;
  value: string;
  hint: string;
  tone?: 'default' | 'good' | 'bad';
  delay?: number;
}) {
  const color = tone === 'good' ? 'text-mint-400' : tone === 'bad' ? 'text-red-400' : 'text-white';
  return (
    <div className="card rise p-5" style={{ animationDelay: `${delay}ms` }}>
      <p className="text-[11px] text-sand-500">{label}</p>
      <p className={`metric mt-2 text-3xl font-semibold ${color}`}>{value}</p>
      <p className="mt-1 text-[11px] leading-5 text-sand-400">{hint}</p>
    </div>
  );
}

export default async function OverviewPage() {
  const user = await getCurrentUser().catch(() => null);

  let batches: BatchRecord[] = [];
  if (user) {
    batches = await listBatchesByOwner(user.id, 24).catch(() => []);
  }
  if (!batches.length) {
    const demoId = await ensureDemoBatch().catch(() => null);
    if (demoId) {
      const demo = await getBatchMeta(demoId).catch(() => null);
      if (demo) batches = [demo];
    }
  }

  const ready = batches.filter((batch) => batch.status === 'ready' && batch.summary);
  const stats = await reviewStats(ready.map((batch) => batch.id)).catch(() => new Map());

  const statFor = (batch: BatchRecord) =>
    stats.get(batch.id) ?? {
      rows: batch.rowCount,
      pass: batch.passCount,
      avgScore: batch.summary?.avgScore ?? 0,
      excluded: 0,
      changed: 0
    };

  const rows = ready.reduce((sum, batch) => sum + statFor(batch).rows, 0);
  const passed = ready.reduce((sum, batch) => sum + statFor(batch).pass, 0);
  const failed = rows - passed;
  const excluded = ready.reduce((sum, batch) => sum + statFor(batch).excluded, 0);
  const changed = ready.reduce((sum, batch) => sum + statFor(batch).changed, 0);
  const weightedQuality = rows
    ? ready.reduce((sum, batch) => sum + statFor(batch).avgScore * statFor(batch).rows, 0) / rows
    : 0;
  const acceptance = rows ? (passed / rows) * 100 : 0;

  const trend: Point[] = [...ready]
    .reverse()
    .slice(-12)
    .map((batch) => {
      const stat = statFor(batch);
      return { label: batch.id, value: stat.rows ? (stat.pass / stat.rows) * 100 : 0 };
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">لوحة التحكم</h1>
          <p className="mt-1 text-xs text-sand-400">
            {user ? `آخر ${fmt(ready.length)} دفعة على حسابك` : 'بتشوف دفعة الديمو. سجّل دخولك عشان تشوف دفعاتك.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="btn-ghost text-xs">
            ارفع دفعة
          </Link>
          <Link href="/methodology" className="btn-ghost text-xs">
            إزاي بنحسب؟
          </Link>
        </div>
      </div>

      {ready.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-sm font-semibold">لسه مفيش دفعات متفحصة</p>
          <p className="mt-1.5 text-xs text-sand-400">ارفع دفعة أو افتح دفعة الديمو، واللوحة هتتعبى لوحدها.</p>
          <Link href="/" className="btn-primary mt-4 text-xs">
            ابدأ من الرئيسية
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-[1.3fr_1fr_1fr]">
            <ScoreHero score={weightedQuality} rows={rows} batches={ready.length} />
            <Tile
              label="نسبة القبول"
              value={pct(acceptance)}
              hint={`${fmt(passed)} سطر عدّى من ${fmt(rows)}`}
              tone={acceptance >= 90 ? 'good' : acceptance < 70 ? 'bad' : 'default'}
              delay={60}
            />
            <Tile
              label="سطور مرفوضة"
              value={fmt(failed)}
              hint={excluded || changed ? `محتاجة مراجعة · بعد المراجعة (${fmt(changed)} حكم اتغيّر، ${fmt(excluded)} مستبعد)` : 'محتاجة مراجعة قبل التدريب'}
              tone={failed > 0 ? 'bad' : 'good'}
              delay={120}
            />
          </div>

          <div className="card rise p-5" style={{ animationDelay: '140ms' }}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">اتجاه نسبة القبول</p>
              <p className="text-[11px] text-sand-500">
                {trend.length > 1 ? `آخر ${fmt(trend.length)} دفعة` : 'نقطة واحدة — الاتجاه بيبان مع الدفعة التانية'}
              </p>
            </div>
            <Trend points={trend} />
          </div>

          <div className="card-solid rise overflow-hidden" style={{ animationDelay: '160ms' }}>
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
              <p className="text-sm font-semibold">الدفعات</p>
              <p className="text-[11px] text-sand-500">الأحدث الأول</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-sand-400">
                  <tr className="border-b border-white/[0.06]">
                    <th className="px-4 py-2 text-right font-medium">الدفعة</th>
                    <th className="px-4 py-2 text-right font-medium">النوع</th>
                    <th className="px-4 py-2 text-right font-medium">التاريخ</th>
                    <th className="px-4 py-2 text-right font-medium">السطور</th>
                    <th className="px-4 py-2 text-right font-medium">القبول</th>
                    <th className="px-4 py-2 text-right font-medium">الجودة</th>
                  </tr>
                </thead>
                <tbody>
                  {ready.map((batch) => {
                    const rate = batch.rowCount ? (batch.passCount / batch.rowCount) * 100 : 0;
                    return (
                      <tr
                        key={batch.id}
                        className="border-b border-white/[0.05] transition-colors duration-150 hover:bg-white/[0.03]"
                      >
                        <td className="px-4 py-2.5">
                          <Link href={`/batches/${batch.id}`} className="font-medium text-white hover:text-mint-400">
                            {batch.sourceName}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-sand-300">{batch.kind === 'audio' ? 'صوت' : 'نصوص'}</td>
                        <td className="metric px-4 py-2.5 text-sand-300">
                          {new Date(batch.createdAt).toLocaleDateString('ar-EG-u-nu-latn', { dateStyle: 'medium' })}
                        </td>
                        <td className="metric px-4 py-2.5 text-sand-300">{fmt(batch.rowCount)}</td>
                        <td
                          className={`metric px-4 py-2.5 ${
                            rate >= 90 ? 'text-mint-400' : rate < 70 ? 'text-red-400' : 'text-white'
                          }`}
                        >
                          {pct(rate)}
                        </td>
                        <td className="metric px-4 py-2.5 text-sand-300">{(batch.summary?.avgScore ?? 0).toFixed(1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] leading-6 text-sand-500">
            كل رقم هنا محسوب من الدفعات المعروضة فعليًا. مفيش أرقام تقديرية ولا مقارنة بمتوسطات خارجية. تفاصيل كل دفعة
            وأسباب الرفض على صفحة الدفعة، والتقرير الكامل بيتنزّل PDF من هناك.
          </p>
        </>
      )}
    </div>
  );
}
