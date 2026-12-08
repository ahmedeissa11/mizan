'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type State = 'working' | 'done' | 'error';

/**
 * Rebuilds the batch statistics after a review edit. The old numbers stay on
 * screen, labelled as stale, until the new snapshot is written, so the two are
 * never read as one set of figures.
 */
export function StatsUpdating({ batchId }: { batchId: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>('working');

  useEffect(() => {
    let cancelled = false;
    const startedAt = Date.now();
    // Keep the processing state on screen long enough to be seen; a flicker reads as "nothing happened".
    const MIN_VISIBLE_MS = 1500;

    const run = async (attempt = 0): Promise<void> => {
      if (cancelled) return;
      try {
        const res = await fetch(`/api/batches/${batchId}/recompute`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'recompute failed');
        if (cancelled) return;
        if (data.stale && attempt < 3) {
          // Another edit landed while this run was computing: start over.
          setTimeout(() => void run(attempt + 1), 400);
          return;
        }
        if (data.stale) {
          setState('error');
          return;
        }
        const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - startedAt));
        setTimeout(() => {
          if (cancelled) return;
          setState('done');
          router.refresh();
        }, wait);
      } catch {
        if (!cancelled) setState('error');
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [batchId, router]);

  if (state === 'done') {
    return <span className="text-[11px] text-mint-400">الأرقام اتحدّثت على نتيجة المراجعة.</span>;
  }
  if (state === 'error') {
    return <span className="text-[11px] text-amber-300">مقدرناش نحدّث الأرقام دلوقتي، اعمل تحديث للصفحة.</span>;
  }
  return (
    <span className="text-[11px] text-amber-200">
      بيتحدّث… الأرقام اللي تحت من قبل آخر تعديل، وبتتبدل كلها مرة واحدة لما يخلص.
    </span>
  );
}
