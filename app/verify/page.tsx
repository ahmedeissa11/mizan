'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type State = { kind: 'working' } | { kind: 'ok' } | { kind: 'error'; message: string };

export default function VerifyPage() {
  const [state, setState] = useState<State>({ kind: 'working' });
  const [missingToken, setMissingToken] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) {
      setMissingToken(true);
      setState({ kind: 'error', message: 'الرابط ناقص التوكن. افتح الرابط اللي في الإيميل زي ما هو.' });
      return;
    }
    fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token })
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'التأكيد مش ناجح.');
        setState({ kind: 'ok' });
      })
      .catch((err: Error) => setState({ kind: 'error', message: err.message }));
  }, []);

  return (
    <div className="mx-auto max-w-md space-y-4 py-8">
      <h1 className="text-2xl font-bold">تأكيد الإيميل</h1>
      {state.kind === 'working' && <p className="card p-5 text-sm text-sand-400">بنتأكد من الرابط…</p>}
      {state.kind === 'ok' && (
        <div className="card space-y-3 p-5 text-sm">
          <p className="font-semibold text-mint-400">إيميلك اتأكد.</p>
          <p className="text-sand-400">تقدر تكمل من حسابك عادي.</p>
          <Link href="/account" className="btn-primary inline-block text-xs">
            روح لحسابك
          </Link>
        </div>
      )}
      {state.kind === 'error' && (
        <div className="card space-y-3 p-5 text-sm">
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{state.message}</p>
          {!missingToken && (
            <p className="text-xs text-sand-400">
              تقدر تطلب رابط جديد من{' '}
              <Link href="/account" className="text-accent-400 hover:underline">
                صفحة حسابك
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
