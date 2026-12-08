'use client';

import { useState } from 'react';

export function VerifyBanner({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function resend() {
    setState('busy');
    setMessage(null);
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'مقدرناش نبعت الإيميل.');
      setState('sent');
    } catch (err) {
      setMessage((err as Error).message);
      setState('error');
    }
  }

  return (
    <div className="card border-amber-400/30 bg-amber-400/5 p-4">
      <p className="text-xs font-semibold text-amber-300">إيميلك لسه مش متأكد</p>
      <p className="mt-1 text-[11px] leading-6 text-sand-400">
        بعتنا رابط تأكيد على <span dir="ltr">{email}</span>. الدفعات وكل حاجة بتشتغل عادي من غير تأكيد، والتأكيد بس
        بيثبت إن الإيميل بتاعك.
      </p>
      {state === 'sent' && <p className="mt-2 text-[11px] text-mint-400">بعتنا رابط جديد. شوف صندوق الوارد.</p>}
      {message && <p className="mt-2 text-[11px] text-red-300">{message}</p>}
      <button onClick={resend} disabled={state === 'busy'} className="btn-primary mt-2 text-[11px] disabled:opacity-60">
        {state === 'busy' ? 'بيبعت…' : 'ابعت رابط تأكيد تاني'}
      </button>
    </div>
  );
}
