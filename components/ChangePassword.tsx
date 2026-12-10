'use client';

import { useState } from 'react';

export function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ current, next })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'حصل خطأ.');
      setDone(true);
      setCurrent('');
      setNext('');
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setOpen(!open)} className="btn-ghost text-xs">
          {open ? 'إلغاء' : 'تغيير الباسورد'}
        </button>
        {done && <span className="text-[11px] text-mint-400">اتغير. الجلسات التانية اتقفلت.</span>}
      </div>
      {open && (
        <form onSubmit={submit} className="space-y-2 rounded-xl border border-white/10 p-3">
          <input
            type="password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            placeholder="الباسورد الحالي"
            className="w-full rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm outline-none focus:border-accent-500/60"
            dir="ltr"
          />
          <input
            type="password"
            required
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder="الباسورد الجديد (8 حروف على الأقل)"
            className="w-full rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm outline-none focus:border-accent-500/60"
            dir="ltr"
          />
          {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full text-xs disabled:opacity-60">
            {busy ? 'لحظة…' : 'احفظ الباسورد الجديد'}
          </button>
        </form>
      )}
    </div>
  );
}
