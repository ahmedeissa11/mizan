'use client';

import { useState } from 'react';
import { SPEECH_VERDICT_LABEL, type SpeechMetrics } from '@/lib/speech';
import { pct } from '@/lib/wer';

export interface ExplorerReason {
  code: string;
  label: string;
  severity: string;
}

export interface ExplorerRow {
  index: number;
  text: string;
  correctedText: string | null;
  score: number;
  verdict: string;
  reasons: ExplorerReason[];
  rescore: { score: number; verdict: string; reasons: ExplorerReason[] } | null;
  excluded: boolean;
  /** Original audio measurements, when this row came from an audio file. */
  audio: {
    durationSec: number | null;
    silenceRatio: number | null;
    charsPerSecond: number | null;
    speech?: SpeechMetrics;
  } | null;
  /** Alignment findings from the original check; a text correction never re-runs these. */
  audioReasons: ExplorerReason[];
}

type Patch = {
  correctedText?: string;
  excluded?: boolean;
};

export interface ExplorerSummary {
  rows: number;
  pass: number;
  /** Rows a human has to look at: neither counted as a pass nor as a failure. */
  review: number;
  fail: number;
  excluded: number;
  passRate: number;
}

export function RowExplorer({
  batchId,
  rows,
  summary: initialSummary
}: {
  batchId: string;
  rows: ExplorerRow[];
  summary: ExplorerSummary;
}) {
  const [state, setState] = useState<ExplorerRow[]>(rows);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The whole batch, not the filtered page: a reviewer must see the effect of an edit on
  // the numbers the report will show, without leaving the explorer.
  const [summary, setSummary] = useState<ExplorerSummary>(initialSummary);

  const send = async (row: ExplorerRow, patch: Patch) => {
    setBusy(row.index);
    setError(null);
    setNote(null);
    try {
      const res = await fetch(`/api/batches/${batchId}/fix`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idx: row.index, ...patch })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'مش عارف أحفظ التعديل.');
      setState((current) =>
        current.map((item) =>
          item.index === row.index
            ? {
                ...item,
                correctedText: data.correctedText ?? null,
                rescore: data.rescore ?? null,
                excluded: Boolean(data.excluded)
              }
            : item
        )
      );
      // The batch statistics are rebuilt after every edit; the response carries the new numbers.
      fetch(`/api/batches/${batchId}/recompute`, { method: 'POST' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; summary?: { total: number; pass: number; review: number; fail: number; passRate: number }; excluded?: number } | null) => {
          if (data?.ok && data.summary) {
            setSummary({
              rows: data.summary.total,
              pass: data.summary.pass,
              review: data.summary.review ?? 0,
              fail: data.summary.fail,
              excluded: data.excluded ?? 0,
              passRate: data.summary.passRate
            });
          }
        })
        .catch(() => undefined);
      if (data.note) setNote(data.note);
      setEditing(null);
      setDraft('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="card p-3">
          <p className="text-[11px] text-sand-500">نسبة النجاح</p>
          <p className="num mt-1 text-xl font-bold text-mint-400">{summary.passRate}%</p>
        </div>
        <div className="card p-3">
          <p className="text-[11px] text-sand-500">عدّت</p>
          <p className="num mt-1 text-xl font-bold text-mint-400">{summary.pass}</p>
        </div>
        <div className="card p-3">
          <p className="text-[11px] text-sand-500">مراجعة بشرية</p>
          <p className="num mt-1 text-xl font-bold text-amber-200">{summary.review ?? 0}</p>
        </div>
        <div className="card p-3">
          <p className="text-[11px] text-sand-500">راسبة</p>
          <p className="num mt-1 text-xl font-bold text-red-300">{summary.fail}</p>
        </div>
        <div className="card p-3">
          <p className="text-[11px] text-sand-500">مستبعدة</p>
          <p className="num mt-1 text-xl font-bold text-sand-300">{summary.excluded}</p>
        </div>
      </section>
      <p className="card p-3 text-[11px] leading-6 text-sand-300">
        الأصل محفوظ دايمًا: التصحيح بيتخزن جنبه، والفحص بيتعاد على النص المصحّح فبتشوف الدرجة والأسباب الجديدة. السطر
        المستبعد بيفضل ظاهر هنا بس بيخرج من أرقام الدفعة ومن التصدير.
      </p>
      {error ? <p className="card border-red-500/30 p-3 text-[11px] text-red-300">{error}</p> : null}
      {note ? <p className="card p-3 text-[11px] text-sand-400">{note}</p> : null}

      {state.map((row) => {
        const isEditing = editing === row.index;
        const fixed = Boolean(row.correctedText);
        const current = row.rescore ?? { score: row.score, verdict: row.verdict, reasons: row.reasons };
        const reasons = row.rescore ? row.rescore.reasons : row.reasons;
        const changedVerdict = row.rescore && row.rescore.verdict !== row.verdict;

        return (
          <article key={row.index} className={`card-solid overflow-hidden ${row.excluded ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DACA] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="metric text-xs text-sand-400">#{row.index + 1}</span>
                <span
                  className={`chip ${
                    current.verdict === 'fail'
                      ? 'border-red-500/40 text-red-300'
                      : current.verdict === 'review'
                        ? 'border-amber-400/40 text-amber-200'
                        : 'border-mint-500/40 text-mint-400'
                  }`}
                >
                  {current.verdict === 'fail' ? 'راسب' : current.verdict === 'review' ? 'مراجعة بشرية' : 'عدّى'}
                </span>
                <span className="metric text-xs text-sand-400">
                  {changedVerdict ? (
                    <>
                      <span className="text-sand-500 line-through">{row.score}</span> → {current.score}
                    </>
                  ) : (
                    current.score
                  )}
                </span>
                {fixed ? <span className="chip border-mint-500/40 text-mint-400">مصحّح</span> : null}
                {row.excluded ? <span className="chip border-[#CFC3A8] text-sand-300">مستبعد</span> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {fixed ? (
                  <button
                    onClick={() => send(row, { correctedText: '' })}
                    disabled={busy === row.index}
                    className="btn-ghost text-[11px] disabled:opacity-50"
                  >
                    رجّع الأصل
                  </button>
                ) : null}
                <button
                  onClick={() => send(row, { excluded: !row.excluded })}
                  disabled={busy === row.index}
                  className="btn-ghost text-[11px] disabled:opacity-50"
                >
                  {row.excluded ? 'رجّعه للداتا' : 'استبعد السطر'}
                </button>
                <button
                  onClick={() => {
                    setEditing(isEditing ? null : row.index);
                    setDraft(row.correctedText ?? row.text);
                  }}
                  className="btn-ghost text-[11px]"
                >
                  {isEditing ? 'إلغاء' : fixed ? 'صحّح تاني' : 'عدّل'}
                </button>
              </div>
            </div>

            <div className="space-y-2 px-3 py-2.5">
              <p className="text-xs leading-6 text-sand-300" dir="auto">
                {row.text}
              </p>
              {fixed && !isEditing ? (
                <p className="rounded-lg border border-mint-500/25 bg-mint-500/[0.06] p-2 text-xs leading-6 text-sand-100" dir="auto">
                  {row.correctedText}
                </p>
              ) : null}
              {row.audio ? (
                <div className="rounded-lg border border-[#E2DACA] bg-[#F7F2E6] p-2 text-[11px] leading-6 text-sand-300">
                  <p className="font-bold text-sand-200">الصوت: تلات نتايج منفصلة</p>
                  <p>١ · فحص النص: {fixed ? 'اتعاد على النص المصحّح فوق' : 'على النص الأصلي'}</p>
                  <p className="num" dir="auto">
                    ٢ · قياسات أصلية: {row.audio.durationSec === null ? 'مدة —' : `${row.audio.durationSec} ثانية`} ·{' '}
                    {row.audio.silenceRatio === null ? 'سكوت —' : `سكوت ${Math.round(row.audio.silenceRatio * 100)}%`} ·{' '}
                    {row.audio.charsPerSecond === null ? 'حرف/ث —' : `${row.audio.charsPerSecond} حرف/ثانية`} — من الملف
                    وقت الرفع وماتغيرتش
                  </p>
                  <p className={fixed ? 'text-amber-300' : undefined}>
                    ٣ · مطابقة الكلام بالنص:{' '}
                    {row.audio.speech
                      ? `${SPEECH_VERDICT_LABEL[row.audio.speech.verdict]}${
                          row.audio.speech.wer === null ? '' : ` (${pct(row.audio.speech.wer)}% اختلاف كلمات)`
                        }`
                      : SPEECH_VERDICT_LABEL.unchecked}{' '}
                    — محسوبة على النص الأصلي
                    {fixed ? '، ومش معاد فحصها بعد تعديل النص' : ''}
                  </p>
                </div>
              ) : null}
              {reasons.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {reasons.map((reason) => (
                    <span key={reason.code} className="chip border-[#E2DACA] text-sand-300">
                      {reason.label}
                    </span>
                  ))}
                </div>
              ) : fixed ? (
                <p className="text-[11px] text-mint-400">الفحص الجديد ملقاش مشاكل في السطر المصحّح.</p>
              ) : null}
              {isEditing ? (
                <div className="space-y-2">
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    rows={3}
                    dir="auto"
                    className="w-full rounded-lg border border-[#E2DACA] bg-ink-950 p-2 text-xs leading-6 text-sand-100 outline-none focus:border-mint-500/50"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => send(row, { correctedText: draft })}
                      disabled={busy === row.index || !draft.trim() || draft.trim() === row.text.trim()}
                      className="btn-primary text-[11px] disabled:opacity-50"
                    >
                      {busy === row.index ? 'بيحفظ…' : 'احفظ وافحص تاني'}
                    </button>
                    <button onClick={() => setEditing(null)} className="btn-ghost text-[11px]">
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
