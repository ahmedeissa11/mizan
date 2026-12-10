'use client';

import Link from 'next/link';
import { useState } from 'react';

export default function ForgotPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/forgot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email })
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

  return (
    <div className="mx-auto max-w-md space-y-4 py-8">
      <h1 className="text-2xl font-bold">باسورد جديد</h1>
      <p className="text-xs leading-6 text-sand-400">
        اكتب إيميلك وهنبعتلك رابط تختار منه باسورد جديد. الرابط صالح ساعة وبيسشتغل مرة واحدة.
      </p>
      {done ? (
        <div className="card space-y-3 p-5 text-sm">
          <p className="font-semibold">لو الإيميل ده متسجل عندنا، الرابط في السكة.</p>
          <p className="text-xs text-sand-400">شوف صندوق الوارد (أو السبام) وافتح الرابط.</p>
          <Link href="/login" className="btn-primary inline-block text-xs">
            رجوع لتسجيل الدخول
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="card space-y-3 p-5">
          <label className="block text-xs text-sand-400">
            الإيميل
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm text-sand-100 outline-none focus:border-accent-500/60"
              dir="ltr"
            />
          </label>
          {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-60">
            {busy ? 'لحظة…' : 'ابعت الرابط'}
          </button>
        </form>
      )}
    </div>
  );
}
