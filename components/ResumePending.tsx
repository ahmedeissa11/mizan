'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const STORAGE_KEY = 'mizan.batches';

/**
 * Opening any page finishes a batch that was still processing when the tab closed:
 * the ids this browser knows about are sent to the server, which runs the remaining
 * chunks inside that request (and, for a signed-in user, also picks up the account's
 * own pending batches). The cron job stays as the safety net.
 */
export function ResumePending() {
  const router = useRouter();

  useEffect(() => {
    let ids: string[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) ids = (JSON.parse(raw) as Array<{ id?: string }>).map((item) => item.id ?? '').filter(Boolean);
    } catch {
      /* ignore */
    }
    fetch('/api/batches/resume', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { finished?: number } | null) => {
        if (data && data.finished) router.refresh();
      })
      .catch(() => {
        /* the cron job will pick it up */
      });
  }, [router]);

  return null;
}
