'use client';

import { useState } from 'react';

export function DeleteBatchButton({ batchId }: { batchId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm('هتمسح الدفعة دي وكل نصوصها نهائيًا. مينفعش ترجعها. متأكد؟')) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/batches/${batchId}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) {
      window.location.href = '/';
      return;
    }
    const data = res ? await res.json().catch(() => ({})) : {};
    setError(data.error || 'مقدرناش نمسح الدفعة.');
    setBusy(false);
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={remove} disabled={busy} className="btn-ghost text-xs text-red-300">
        {busy ? 'بيمسح...' : 'امسح الدفعة'}
      </button>
      {error ? <span className="text-xs text-red-300">{error}</span> : null}
    </span>
  );
}

export function DeleteAccountButton({ hasPassword }: { hasPassword: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm('هتمسح حسابك وكل دفعاتك ومفاتيح الـAPI نهائيًا. متأكد؟')) return;
    const answer = window.prompt(hasPassword ? 'اكتب الباسورد للتأكيد' : 'اكتب DELETE للتأكيد');
    if (!answer) return;
    setBusy(true);
    setError(null);
    const res = await fetch('/api/account', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(hasPassword ? { password: answer } : { confirm: answer })
    }).catch(() => null);
    if (res?.ok) {
      window.location.href = '/';
      return;
    }
    const data = res ? await res.json().catch(() => ({})) : {};
    setError(data.error || 'مقدرناش نمسح الحساب.');
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={remove} disabled={busy} className="btn-ghost text-xs text-red-300">
        {busy ? 'بيمسح...' : 'امسح حسابي وكل بياناتي'}
      </button>
      {error ? <p className="text-xs text-red-300">{error}</p> : null}
    </div>
  );
}
