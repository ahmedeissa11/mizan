'use client';

import { useCallback, useEffect, useState } from 'react';

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export function ApiKeys() {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/keys');
    const data = await res.json();
    if (res.ok) setKeys(data.keys || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function create() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name || 'مفتاح' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'حصل خطأ.');
      setFresh(data.key.key);
      setName('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    try {
      await fetch(`/api/keys/${id}`, { method: 'DELETE' });
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-sm font-bold">مفاتيح API</h2>
        <p className="mt-1 text-xs leading-6 text-sand-400">
          المفتاح بيدخل بيه على <span dir="ltr">/api/v1</span> من غير كوكيز. بيتعرض مرة واحدة وقت الإنشاء، وبعدها بنحفظ
          الهاش بس. الحد: 60 طلب في الدقيقة لكل مفتاح.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم المفتاح (مثال: production)"
          className="flex-1 rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm outline-none focus:border-accent-500/60"
          dir="auto"
        />
        <button onClick={create} disabled={busy} className="btn-primary text-xs disabled:opacity-60">
          {busy ? 'لحظة…' : 'مفتاح جديد'}
        </button>
      </div>

      {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}

      {fresh && (
        <div className="rounded-xl border border-mint-500/40 bg-mint-500/10 p-3">
          <p className="text-xs font-semibold text-mint-400">المفتاح الجديد (هتشوفه هنا بس)</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-ink-900 px-2 py-1.5 text-[11px] text-sand-100" dir="ltr">
              {fresh}
            </code>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(fresh);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
              className="btn-ghost text-[11px]"
            >
              {copied ? 'اتنسخ' : 'انسخ'}
            </button>
          </div>
        </div>
      )}

      {keys.length === 0 ? (
        <p className="text-xs text-sand-500">مفيش مفاتيح لسه.</p>
      ) : (
        <ul className="space-y-2">
          {keys.map((key) => (
            <li key={key.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 p-3 text-xs">
              <span className="min-w-0 flex-1 truncate">
                {key.name}
                <span className="mx-2 text-sand-500" dir="ltr">
                  {key.prefix}…
                </span>
              </span>
              <span className="num shrink-0 text-[11px] text-sand-500">
                {key.revokedAt
                  ? 'ملغي'
                  : key.lastUsedAt
                    ? `آخر استخدام ${new Date(key.lastUsedAt).toLocaleDateString('ar-EG')}`
                    : 'لسه مستخدمش'}
              </span>
              {!key.revokedAt && (
                <button onClick={() => revoke(key.id)} disabled={busy} className="btn-ghost shrink-0 text-[11px] disabled:opacity-60">
                  إلغاء
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
