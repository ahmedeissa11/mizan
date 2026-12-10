'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  ASR_MODELS,
  DEFAULT_ASR_MODEL,
  LARGE_MODEL_WARNING,
  chooseModel,
  estimateProcessingSeconds,
  formatWait,
  isLongAudio,
  readDeviceProfile,
  phaseLabel,
  transcribeFile,
  type ProgressEvent
} from '@/lib/asr';
import { toCsv } from '@/lib/csv';

export default function TranscribePage() {
  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [model, setModel] = useState(DEFAULT_ASR_MODEL);
  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [raw, setRaw] = useState('');
  const [corrected, setCorrected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [confirmedLong, setConfirmedLong] = useState(false);
  const [memoryNote, setMemoryNote] = useState<string | null>(null);
  const [risk, setRisk] = useState<'low' | 'unknown' | 'ok'>('unknown');
  const inputRef = useRef<HTMLInputElement>(null);
  const longRun = duration !== null && isLongAudio(duration);

  useEffect(() => {
    const decision = chooseModel(readDeviceProfile());
    setRisk(decision.risk);
    if (decision.reason === 'low-memory') {
      setModel(decision.model);
      setMemoryNote(
        'جهازك بيقول إن الذاكرة حوالي 4 جيجا أو أقل، فبدأنا بموديل small عشان الصفحة ماتقعش أثناء تحميل الموديل الكبير. تقدر تغيّر الموديل من القائمة بنفسك.'
      );
    }
  }, []);

  function pick(next: File | null) {
    setFile(next);
    setRaw('');
    setCorrected('');
    setSeconds(null);
    setElapsed(null);
    setDuration(null);
    setConfirmedLong(false);
    setError(null);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(next ? URL.createObjectURL(next) : null);
  }

  async function run() {
    if (!file) return;
    if (longRun && !confirmedLong) {
      setError('الملف طويل. اقرا الوقت المتوقع تحت وقرر قبل ما نبدأ.');
      return;
    }
    setBusy(true);
    setError(null);
    setProgress(null);
    setRaw('');
    setCorrected('');
    const started = performance.now();
    try {
      const result = await transcribeFile(file, { model, onProgress: setProgress });
      setRaw(result.text);
      setCorrected(result.text);
      setSeconds(result.seconds);
      setElapsed((performance.now() - started) / 1000);
      if (!result.text) setError('الموديل مرجّعش كلام. جرّب ملف فيه كلام أوضح أو أطول.');
    } catch (err) {
      setError(`التفريغ مش ناجح: ${(err as Error).message}`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  const baseName = (file?.name || 'transcript').replace(/\.[^.]+$/, '');
  const modelInfo = ASR_MODELS.find((m) => m.id === model);
  const edited = raw !== '' && corrected !== raw;

  return (
    <div className="mx-auto max-w-3xl space-y-5 py-4">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">تفريغ صوت لكلام مكتوب</h1>
        <p className="text-sm leading-7 text-sand-300">
          ارفع ملف صوتي لوحده من غير ترانسكريبت، والصفحة تفرّغه هنا جوّه المتصفح. مفيش رفع للسيرفر ومفيش API مدفوع:
          الموديل بينزل من CDN مجاني أول مرة بس، وبعدها بيتخزن في المتصفح.
        </p>
        <p className="text-[11px] leading-6 text-sand-500">
          التفريغ الآلي مش دقيق ١٠٠٪، خصوصًا في اللهجات. النص الخام بيتحفظ زي ما الموديل طلعه، وتعديلك بيتحفظ جنبه،
          والاتنين بيتصدّروا مع بعض عشان تقدر تقارن.
        </p>
      </header>

      <section className="card space-y-3 p-5">
        <label className="block text-xs text-sand-400">
          ملف صوتي (mp3, wav, m4a, ogg, flac)
          <input
            ref={inputRef}
            type="file"
            accept="audio/*"
            onChange={(event) => pick(event.target.files?.[0] ?? null)}
            className="mt-2 w-full text-xs text-sand-300"
          />
        </label>

        <label className="block text-xs text-sand-400">
          الموديل
          <select
            value={model}
            onChange={(event) => setModel(event.target.value)}
            className="mt-1 w-full rounded-lg border border-[#E2DACA] bg-ink-900 p-2.5 text-sm text-sand-100 outline-none focus:border-mint-500/60"
            dir="ltr"
          >
            {ASR_MODELS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} · ~{item.downloadMb}MB
              </option>
            ))}
          </select>
        </label>
        {memoryNote && (
          <p className="rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-2.5 text-[11px] leading-6 text-amber-200">
            {memoryNote}
          </p>
        )}
        {model === DEFAULT_ASR_MODEL && risk !== 'low' && (
          <p className="text-[11px] leading-6 text-sand-500">{LARGE_MODEL_WARNING}</p>
        )}
        {modelInfo && (
          <p className="text-[11px] leading-6 text-sand-500">
            {modelInfo.note}. القياس: {modelInfo.evidence}. أول استخدام للموديل ده بينزّل حوالي{' '}
            {modelInfo.downloadMb} ميجا، وبعد كده بيتخزن.
          </p>
        )}

        {audioUrl && (
          <audio
            controls
            src={audioUrl}
            className="w-full"
            onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || null)}
          />
        )}

        {longRun && duration !== null && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-[11px] leading-6 text-amber-200">
            <p className="font-semibold">الملف ده طويل ({Math.round(duration)} ثانية صوت).</p>
            <p className="mt-1">
              التفريغ في المتصفح بيمشي بسرعة حوالي {formatWait(estimateProcessingSeconds(duration))} للملف ده، والصفحة
              هتفضل شغالة طول الوقت. لو عندك الترانسكريبت جاهز، ارفعه من{' '}
              <Link href="/#upload" className="underline">
                صفحة الرفع
              </Link>{' '}
              بدل ما تستنى.
            </p>
            {!confirmedLong ? (
              <button onClick={() => setConfirmedLong(true)} className="btn-ghost mt-2 text-[11px]" type="button">
                فاهم، كمّل بالتفريغ
              </button>
            ) : (
              <p className="mt-2 text-amber-100">تمام، اضغط «فرّغ الصوت» لما تكون جاهز.</p>
            )}
          </div>
        )}

        <button onClick={run} disabled={!file || busy} className="btn-primary w-full text-xs disabled:opacity-60">
          {busy ? 'بيشتغل…' : 'فرّغ الصوت'}
        </button>

        {busy && progress && (
          <p className="num text-[11px] text-sand-400" dir="rtl">
            {phaseLabel(progress)}
            {progress.phase === 'model' ? ` · ${progress.pct}%` : '…'}
          </p>
        )}
        {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
      </section>

      {(raw || seconds !== null) && (
        <section className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold">النص</p>
            <p className="num text-[11px] text-sand-500">
              {seconds !== null ? `${seconds.toFixed(1)} ثانية صوت` : ''}
              {elapsed !== null ? ` · ${elapsed.toFixed(1)} ثانية معالجة` : ''}
            </p>
          </div>

          <label className="block text-xs text-sand-400">
            النص الخام زي ما الموديل طلعه
            <textarea
              value={raw}
              readOnly
              rows={4}
              dir="auto"
              className="mt-1 w-full rounded-xl border border-[#E2DACA] bg-[#F7F2E6] p-3 text-xs leading-6 text-sand-400"
            />
          </label>

          <label className="block text-xs text-sand-400">
            النص بعد التصحيح (ده اللي بيتصدّر)
            <textarea
              value={corrected}
              onChange={(event) => setCorrected(event.target.value)}
              rows={6}
              dir="auto"
              className="mt-1 w-full rounded-xl border border-[#E2DACA] bg-ink-900 p-3 text-sm leading-7 text-sand-100 outline-none focus:border-mint-500/60"
            />
          </label>
          {edited && <p className="text-[11px] text-mint-400">عدّلت النص، والتصدير هيشيل النسختين.</p>}

          <div className="flex flex-wrap gap-2">
            <button onClick={() => navigator.clipboard?.writeText(corrected)} className="btn-primary text-[11px]" type="button">
              انسخ النص
            </button>
            <button
              onClick={() => download(`${baseName}.txt`, corrected, 'text/plain;charset=utf-8')}
              className="btn-ghost text-[11px]"
              type="button"
            >
              نزّل txt
            </button>
            <button
              onClick={() =>
                download(
                  `${baseName}.csv`,
                  toCsv([{ file: file?.name ?? '', model, raw, corrected }], ['file', 'model', 'raw', 'corrected']),
                  'text/csv;charset=utf-8'
                )
              }
              className="btn-ghost text-[11px]"
              type="button"
            >
              نزّل CSV (خام + مصحح)
            </button>
          </div>
          <p className="text-[11px] leading-6 text-sand-500">
            عايز تحاسب النص؟ نزّل الـ CSV وارفعه من{' '}
            <Link href="/" className="text-mint-400 hover:underline">
              الصفحة الرئيسية
            </Link>
            .
          </p>
        </section>
      )}
    </div>
  );
}
