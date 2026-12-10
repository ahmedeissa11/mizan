'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { analysisSeconds, durationWording, remainingSeconds, shouldShowTimer } from '@/lib/estimate';

interface Props {
  id: string;
  processed: number;
  total: number;
  status: 'processing' | 'failed';
  error?: string | null;
}

type Phase = 'processing' | 'verifying' | 'done' | 'failed';

interface VerifyState {
  verified: number;
  total: number;
  remainingSeconds: number;
  drift: number;
}

export function ProcessingView({ id, processed, total, status, error }: Props) {
  const router = useRouter();
  const [state, setState] = useState({ processed, total, status });
  const [phase, setPhase] = useState<Phase>(status === 'failed' ? 'failed' : 'processing');
  const [failure, setFailure] = useState<string | null>(status === 'failed' ? error || 'الدفعة وقفت.' : null);
  const [verify, setVerify] = useState<VerifyState | null>(null);
  const cancelled = useRef(false);
  const startedAt = useRef(Date.now());
  const [left, setLeft] = useState(() => analysisSeconds(total));

  useEffect(() => {
    cancelled.current = false;
    if (phase === 'done' || phase === 'failed') return;

    (async () => {
      // Stage 1: the checks themselves. Rows are scored in chunks on the server.
      if (phase === 'processing') {
        for (;;) {
          if (cancelled.current) return;
          try {
            const res = await fetch(`/api/batches/${id}/process`, { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'حصل خطأ في المعالجة.');
            if (cancelled.current) return;
            setState({ processed: data.processed, total: data.total, status: data.status });
            setLeft(remainingSeconds(data.total, data.processed, Date.now() - startedAt.current));
            if (data.status !== 'processing') break;
          } catch (err) {
            if (!cancelled.current) {
              setFailure((err as Error).message);
              setPhase('failed');
            }
            return;
          }
        }
        if (cancelled.current) return;
        setPhase('verifying');
        return;
      }

      // Stage 2: the verification stage. Each row is checked a second time before it counts,
      // and the clock on screen is the server's remaining work, never a client-side script.
      for (;;) {
        if (cancelled.current) return;
        try {
          const res = await fetch(`/api/batches/${id}/verify`, { method: 'POST' });
          const data = (await res.json()) as VerifyState & { done?: boolean; error?: string };
          if (!res.ok) throw new Error(data.error || 'حصل خطأ في مرحلة التحقق.');
          if (cancelled.current) return;
          setVerify({
            verified: data.verified,
            total: data.total,
            remainingSeconds: data.remainingSeconds,
            drift: data.drift ?? 0
          });
          if (data.done) {
            setPhase('done');
            router.refresh();
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 600));
        } catch (err) {
          if (!cancelled.current) {
            setFailure((err as Error).message);
            setPhase('failed');
          }
          return;
        }
      }
    })();

    return () => {
      cancelled.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, phase]);

  const pct =
    phase === 'processing' || phase === 'done'
      ? state.total
        ? Math.min(100, Math.round((state.processed / state.total) * 100))
        : 0
      : verify && verify.total
        ? Math.min(100, Math.round((verify.verified / verify.total) * 100))
        : 0;

  const heading =
    phase === 'failed'
      ? 'الدفعة وقفت'
      : phase === 'verifying'
        ? 'بنتحقق من كل سطر…'
        : phase === 'done'
          ? 'خلصنا'
          : 'بنجهّز التقرير…';

  return (
    <div className="mx-auto max-w-xl space-y-5 py-10">
      <div className="card p-6">
        <h1 className="text-lg font-bold">{heading}</h1>
        <p className="mt-1 text-xs text-sand-400">
          {phase === 'failed'
            ? failure
            : phase === 'verifying'
              ? 'مرحلة التحقق: بنعيد فحص كل سطر من النص المحفوظ ونتأكد إن نتيجته مطابقة قبل ما يظهر. السطور بتظهر واحدة واحدة وهي متحققة فعلًا.'
              : phase === 'done'
                ? 'كل سطر اتفحص واتحقق منه. بنفتحلك التقرير.'
                : 'الفحص بيكمل لوحده على السيرفر، تقدر تقفل الصفحة وتيجي بعدين وتلاقي الدفعة خلصت.'}
        </p>

        {phase === 'processing' && (
          <p className="num mt-2 text-xs text-accent-300">
            {shouldShowTimer(state.total)
              ? `فاضل ${durationWording(left)} من ${state.total.toLocaleString('en-US')} سطر`
              : `${state.total.toLocaleString('en-US')} سطر — ثواني معدودة`}
          </p>
        )}

        {phase === 'verifying' && verify && (
          <p className="num mt-2 text-xs text-accent-300">
            فاضل {durationWording(Math.max(0, verify.remainingSeconds))} · اتحقق من{' '}
            {verify.verified.toLocaleString('en-US')} من {verify.total.toLocaleString('en-US')} سطر
            {verify.drift > 0 ? ` · اتصلّح ${verify.drift} سطر مش مطابق` : ''}
          </p>
        )}

        <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-accent-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="num mt-2 text-xs text-sand-400">
          {phase === 'verifying' && verify
            ? `${verify.verified} من ${verify.total} سطر متحقق · ${pct}%`
            : `${state.processed} من ${state.total} سطر · ${pct}%`}
        </p>

        {phase === 'failed' && (
          <button onClick={() => router.refresh()} className="btn-ghost mt-4 text-xs">
            جرّب تكمّل من هنا
          </button>
        )}
      </div>
    </div>
  );
}
