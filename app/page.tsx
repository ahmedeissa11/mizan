'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ResumePending } from '@/components/ResumePending';
import { durationWording, estimateSeconds, shouldShowTimer } from '@/lib/estimate';

interface RecentItem {
  id: string;
  sourceName: string;
  rowCount: number;
  passRate: number;
  kind: string;
  createdAt: string;
  /** 'processing' while the server is still scoring the batch; the stored numbers are placeholders then. */
  status?: string;
}

const STORAGE_KEY = 'mizan.batches';

export default function HomePage() {
  const [textFileName, setTextFileName] = useState<string | null>(null);
  const [textRowCount, setTextRowCount] = useState<number | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [me, setMe] = useState<{ email: string } | null>(null);
  const textInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => setMe(data.user ?? null))
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    let stored: RecentItem[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) stored = JSON.parse(raw).slice(0, 6);
    } catch {
      /* ignore */
    }
    if (stored.length === 0) return;
    setRecent(stored);
    // The list is stored at upload time, when a long batch may still be processing, so the numbers
    // in it can be stale or zero. Replace them with the batch's current state from the server.
    const ids = stored.map((item) => item.id).join(',');
    fetch(`/api/batches?ids=${encodeURIComponent(ids)}`)
      .then((res) => res.json())
      .then((data: { batches?: Array<{ id: string; rowCount: number; passRate: number; status: string }> }) => {
        const live = new Map((data.batches ?? []).map((batch) => [batch.id, batch]));
        setRecent(
          stored.map((item) => {
            const batch = live.get(item.id);
            if (!batch) return item;
            return { ...item, rowCount: batch.rowCount, passRate: batch.passRate, status: batch.status };
          })
        );
      })
      .catch(() => {
        /* keep the stored numbers */
      });
  }, []);

  function remember(item: RecentItem) {
    const next = [item, ...recent.filter((r) => r.id !== item.id)].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  async function post(form: FormData, label: string, sourceName: string) {
    setBusy(label);
    setError(null);
    try {
      const res = await fetch('/api/batches', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'حصل خطأ غير متوقع.');
      remember({
        id: data.id,
        sourceName,
        rowCount: data.rowCount ?? data.total ?? 0,
        passRate: data.passRate ?? 0,
        kind: String(form.get('kind')),
        createdAt: new Date().toISOString()
      });
      router.push(`/batches/${data.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  async function submitText(event: React.FormEvent) {
    event.preventDefault();
    const file = textInput.current?.files?.[0];
    if (!file) {
      setError('اختار ملف CSV أو JSONL أو TXT الأول.');
      return;
    }
    if (/\.(zip|rar|7z|gz)$/i.test(file.name) || file.type.includes('zip')) {
      setError('الملف اللي اخترته مضغوط (ZIP). فك الضغط الأول وارفع ملف الـCSV اللي جوّاه.');
      return;
    }
    const form = new FormData();
    form.set('kind', 'text');
    form.set('file', file);
    await post(form, 'text', file.name);
  }

  return (
    <div className="space-y-10">
      <ResumePending />
      <section className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div className="space-y-5">
          <span className="chip border-accent-500/30 bg-accent-500/10 text-accent-400">فحص حتمي بدون أي خدمة مدفوعة</span>
          <h1 className="text-3xl font-bold leading-snug sm:text-4xl">
            منصة ذكاء جودة للداتا العربية
          </h1>
          <p className="max-w-xl text-sm leading-7 text-sand-300 sm:text-base">
            من الرَفْع للتقرير: ميزان بيقرا ملف CSV/JSONL أو ملف نصي، وبيفحص كل سطر — سلامة الحروف، اللهجة، التكرار،
            الشكل، والبيانات الشخصية. النتيجة: درجة، حكم ناجح/راسب/مراجعة، وسبب واضح لكل خصم.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="#upload" className="btn-primary">
              ارفع دفعتك
            </a>
            <Link href="/methodology" className="btn-ghost">
              إزاي بنحسب؟
            </Link>
          </div>
        </div>
        <div className="card p-5">
          <p className="mb-3 text-xs font-semibold text-sand-500">اللي بيتقاس في كل سطر</p>
          <ul className="grid grid-cols-2 gap-2 text-xs text-sand-300">
            {['سلامة الترميز', 'لهجة (مصري/خليجي/شامي/فصحى)', 'تكرار وحشو', 'أسطر شبه مكررة', 'طول شاذ', 'بيانات شخصية', 'ألفاظ خارج'].map((item) => (
              <li key={item} className="rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-sand-400">مين اللي محتاج ميزان</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-sm font-bold">فرق بتدرّب موديلات عربية</p>
            <p className="mt-1.5 text-xs leading-6 text-sand-400">
              قبل ما تدفع فلوس على داتا، اعرف نسبة اللي يستاهل منها، وأكتر أسباب الرفض، والصفوف اللي فيها المشكلة.
            </p>
          </div>
          <div className="card p-4">
            <p className="text-sm font-bold">شركات تجميع ومراجعة داتا</p>
            <p className="mt-1.5 text-xs leading-6 text-sand-400">
              تسليم الدفعة بيبقى معاه تقرير بأرقام: نسبة القبول، اللهجات، والبيانات الشخصية اللي لازم تتشال.
            </p>
          </div>
          <div className="card p-4">
            <p className="text-sm font-bold">مطوّرين بيدخلوا الفحص في الـ pipeline</p>
            <p className="mt-1.5 text-xs leading-6 text-sand-400">
              مفتاح API من حسابك، وبترفع دفعة وبترجع تقرير كامل بـ JSON أو CSV من غير أي واجهة.
            </p>
          </div>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">إزاي بيشتغل</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          <li className="rounded-xl border border-white/10 p-3.5">
            <span className="num text-xs text-accent-400">1</span>
            <p className="mt-1 text-sm font-semibold">ارفع الدفعة</p>
            <p className="mt-1 text-xs leading-6 text-sand-400">ملف CSV أو JSONL أو نصي لحد 20,000 سطر.</p>
          </li>
          <li className="rounded-xl border border-white/10 p-3.5">
            <span className="num text-xs text-accent-400">2</span>
            <p className="mt-1 text-sm font-semibold">بنفحص كل سطر</p>
            <p className="mt-1 text-xs leading-6 text-sand-400">ست فحوصات: ترميز، لهجة، تكرار، طول، بيانات شخصية، وألفاظ.</p>
          </li>
          <li className="rounded-xl border border-white/10 p-3.5">
            <span className="num text-xs text-accent-400">3</span>
            <p className="mt-1 text-sm font-semibold">تقرير قابل للتفسير</p>
            <p className="mt-1 text-xs leading-6 text-sand-400">درجة وحكم وسبب لكل سطر، وتصدير CSV/JSON، ونفس الحاجة من الـ API.</p>
          </li>
        </ol>
        <p className="mt-4 text-[11px] leading-6 text-sand-500">
          مجاني بالكامل دلوقتي: مفيش خطط مدفوعة ولا بطاقة، والفحوصات كلها حتمية وبتشتغل على السيرفر من غير أي موديل مدفوع.
        </p>
      </section>

      <section id="upload" className="card p-5 sm:p-6">
        <div className="mb-5">
          <h2 className="text-lg font-bold">دفعة جديدة</h2>
        </div>

        {!me && (
          <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/[0.07] p-3.5">
            <p className="text-sm font-bold text-amber-200">إنت مش مسجّل دخول</p>
            <p className="mt-1 text-xs leading-6 text-amber-100/80">
              الدفعة هتتحفظ في المتصفح ده بس. لو مسحت بيانات المتصفح، أو فتحت من جهاز تاني، مش هتلاقيها.
            </p>
            <Link href="/login" className="btn-primary mt-2.5 inline-block text-[11px]">
              سجّل دخول واحتفظ بدفعاتك
            </Link>
          </div>
        )}

          <form onSubmit={submitText} className="space-y-4">
            <div className="rounded-xl border border-dashed border-white/20 bg-white/[0.02] p-6 text-center">
              {/* No accept filter: iOS Files greys out a .csv it types as plain text when accept is narrow. */}
              <input
                ref={textInput}
                id="batch-file"
                type="file"
                accept=".csv,.jsonl,.txt,.tsv,text/csv,text/plain,application/json"
                className="sr-only"
                onChange={async (event) => {
                  const file = event.target.files?.[0] ?? null;
                  setTextFileName(file?.name ?? null);
                  setTextRowCount(null);
                  if (!file) return;
                  // Counted from the file itself so the estimate matches this upload, not a guess.
                  const text = await file.text().catch(() => '');
                  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '').length;
                  setTextRowCount(lines > 0 ? lines : null);
                }}
              />
              <label htmlFor="batch-file" className="btn-ghost mx-auto inline-flex cursor-pointer">
                اختار ملف CSV أو JSONL
              </label>
              <span className="mt-2 block text-xs text-sand-400" dir="auto">
                {textFileName || 'ملف .csv أو .jsonl أو .txt — أي ملف نصي'}
              </span>
              <span className="mt-1 block text-xs text-sand-500">
                لازم يكون فيه عمود نص (text / transcript / content / النص). الحد الأقصى 20,000 سطر. الملف المضغوط (ZIP)
                بيتفك الأول.
              </span>
              {textRowCount !== null && (
                <span className="num mt-2 block text-xs text-accent-300">
                  الملف فيه حوالي {textRowCount.toLocaleString('en-US')} سطر — الفحص {durationWording(estimateSeconds(textRowCount))}
                  {shouldShowTimer(textRowCount) ? '' : ' (بيخلص قبل ما تعدّ للعشرة)'}
                </span>
              )}
            </div>
            <button type="submit" disabled={busy !== null} className="btn-primary w-full disabled:opacity-60">
              {busy === 'text' ? 'بنفحص الدفعة…' : 'افحص الدفعة'}
            </button>
          </form>
        {error && <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}

        <p className="mt-4 text-[11px] leading-6 text-sand-500">
          {me ? (
            <>الدفعات بتتحفظ في حسابك ({me.email}) وتشوفها من أي جهاز.</>
          ) : (
            <>بتقدر ترفع من غير حساب، بس الدفعة بتفضل على المتصفح ده بس.</>
          )}
        </p>
      </section>

      {recent.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-sand-400">دفعاتك الأخيرة (محفوظة في المتصفح ده)</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {recent.map((item) => (
              <li key={item.id}>
                <Link href={`/batches/${item.id}`} className="card flex items-center justify-between gap-3 p-3 text-sm hover:border-accent-500/40">
                  <span className="truncate">{item.sourceName}</span>
                  <span className="num shrink-0 text-xs text-sand-400">
                    {item.status === 'processing' ? 'قيد المعالجة' : `${item.rowCount} سطر · ${item.passRate}% ناجح`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
