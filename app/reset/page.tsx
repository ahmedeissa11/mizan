'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export default function ResetPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') || '');
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError('الباسوردين مش زي بعض.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'حصل خطأ.');
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-8">
        <h1 className="text-2xl font-bold">تم</h1>
        <div className="card space-y-3 p-5 text-sm">
          <p className="font-semibold text-mint-400">الباسورد اتغيّر.</p>
          <p className="text-xs text-sand-400">كل الجلسات القديمة اتقفلت. سجل دخول بالباسورد الجديد.</p>
          <Link href="/login" className="btn-primary inline-block text-xs">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4 py-8">
      <h1 className="text-2xl font-bold">اختار باسورد جديد</h1>
      <form onSubmit={submit} className="card space-y-3 p-5">
        <label className="block text-xs text-sand-400">
          الباسورد الجديد
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm text-sand-100 outline-none focus:border-accent-500/60"
            dir="ltr"
          />
        </label>
        <label className="block text-xs text-sand-400">
          كرّره
          <input
            type="password"
            required
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm text-sand-100 outline-none focus:border-accent-500/60"
            dir="ltr"
          />
        </label>
        {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
        <button type="submit" disabled={busy || !token} className="btn-primary w-full disabled:opacity-60">
          {busy ? 'لحظة…' : token ? 'غيّر الباسورد' : 'الرابط ناقص التوكن'}
        </button>
      </form>
    </div>
  );
}
