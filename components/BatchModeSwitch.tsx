'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Shows which mode the batch is judged in and lets the user change it. The mode is a
 * stated rule, not a hidden one: a single word in a sentence dataset goes to a human for
 * review, while in a word list (dictionary, terminology sheet) one word per row is normal.
 */
export function BatchModeSwitch({ batchId, mode }: { batchId: string; mode: 'sentences' | 'words' }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'sentences' | 'words' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function change(next: 'sentences' | 'words') {
    if (next === mode || busy) return;
    setBusy(next);
    setError(null);
    try {
      const res = await fetch(`/api/batches/${batchId}/mode`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: next })
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'مش قادرين نغيّر الوضع.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'مش قادرين نغيّر الوضع.');
    } finally {
      setBusy(null);
    }
  }

  const options: { key: 'sentences' | 'words'; label: string; hint: string }[] = [
    { key: 'sentences', label: 'جمل', hint: 'السطر بكلمة واحدة يتحوّل لمراجعة بشرية.' },
    { key: 'words', label: 'قائمة كلمات', hint: 'قاموس أو مصطلحات: الكلمة الواحدة طبيعية.' }
  ];

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-sand-500">وضع الدفعة</p>
          <p className="mt-0.5 text-sm text-sand-200">
            {mode === 'words' ? 'قائمة كلمات (قاموس/مصطلحات)' : 'جمل'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => change(option.key)}
              disabled={busy !== null}
              className={`chip ${
                mode === option.key
                  ? 'border-accent-500/40 bg-accent-500/10 text-accent-400'
                  : 'border-white/10 text-sand-300 hover:border-white/25'
              }`}
              title={option.hint}
            >
              {busy === option.key ? '…' : option.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-sand-500">
        {mode === 'words'
          ? 'في الوضع ده الكلمة الواحدة مش بتتحوّل لمراجعة، لأن ده شكل الصف الطبيعي في القاموس.'
          : 'في الوضع ده السطر اللي فيه كلمة واحدة بيتحوّل لمراجعة بشرية، لأن كلمة واحدة مش كفاية للحكم على الجودة أو اللهجة أو المعنى.'}
      </p>
      {error ? <p className="mt-1 text-[11px] text-red-300">{error}</p> : null}
    </section>
  );
}
