'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Props {
  id: string;
  processed: number;
  total: number;
  status: 'processing' | 'failed';
  error?: string | null;
}

export function ProcessingView({ id, processed, total, status, error }: Props) {
  const router = useRouter();
  const [state, setState] = useState({ processed, total, status });
  const [failure, setFailure] = useState<string | null>(status === 'failed' ? error || 'الدفعة وقفت.' : null);
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    if (state.status !== 'processing') return;

    (async () => {
      for (;;) {
        if (cancelled.current) return;
        try {
          const res = await fetch(`/api/batches/${id}/process`, { method: 'POST' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'حصل خطأ في المعالجة.');
          if (cancelled.current) return;
          setState({ processed: data.processed, total: data.total, status: data.status });
          if (data.status !== 'processing') {
            router.refresh();
            return;
          }
        } catch (err) {
          if (!cancelled.current) setFailure((err as Error).message);
          return;
        }
      }
    })();

    return () => {
      cancelled.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const pct = state.total ? Math.min(100, Math.round((state.processed / state.total) * 100)) : 0;

  return (
    <div className="mx-auto max-w-xl space-y-5 py-10">
      <div className="card p-6">
        <h1 className="text-lg font-bold">{failure ? 'الدفعة وقفت' : 'بنجهّز التقرير…'}</h1>
        <p className="mt-1 text-xs text-sand-400">
          {failure
            ? failure
            : 'الفحص بيكمل لوحده على السيرفر، تقدر تقفل الصفحة وتيجي بعدين وتلاقي الدفعة خلصت.'}
        </p>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-mint-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="num mt-2 text-xs text-sand-400">
          {state.processed} من {state.total} سطر · {pct}%
        </p>
        {failure && (
          <button onClick={() => router.refresh()} className="btn-ghost mt-4 text-xs">
            جرّب تكمّل من هنا
          </button>
        )}
      </div>
    </div>
  );
}
