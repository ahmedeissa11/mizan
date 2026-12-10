'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function LoginForm({ emailFlows }: { emailFlows: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, name: name || undefined })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'حصل خطأ.');
      router.push('/account');
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-5 py-6">
      <div>
        <h1 className="text-2xl font-bold">{mode === 'login' ? 'تسجيل الدخول' : 'حساب جديد'}</h1>
        <p className="mt-1 text-xs leading-6 text-sand-400">
          بالحساب، دفعاتك بتتحفظ على السيرفر وتشوفها من أي جهاز. من غير حساب، الدفعة بتشتغل عادي بس تاريخها بيتحفظ في
          المتصفح ده بس.
        </p>
      </div>

      <div className="flex rounded-xl border border-white/10 p-1 text-xs">
        <button
          onClick={() => setMode('login')}
          className={`flex-1 rounded-lg px-3 py-1.5 ${mode === 'login' ? 'bg-white/10 font-semibold' : 'text-sand-400'}`}
        >
          دخول
        </button>
        <button
          onClick={() => setMode('signup')}
          className={`flex-1 rounded-lg px-3 py-1.5 ${mode === 'signup' ? 'bg-white/10 font-semibold' : 'text-sand-400'}`}
        >
          حساب جديد
        </button>
      </div>

      <form onSubmit={submit} className="card space-y-3 p-5">
        {mode === 'signup' && (
          <label className="block text-xs text-sand-400">
            الاسم (اختياري)
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-ink-900 p-2.5 text-sm text-sand-100 outline-none focus:border-accent-500/60"
              dir="auto"
            />
          </label>
        )}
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
        <label className="block text-xs text-sand-400">
          الباسورد {mode === 'signup' && <span className="text-sand-500">(8 حروف على الأقل)</span>}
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

        {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}

        <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-60">
          {busy ? 'لحظة…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}
        </button>
        {emailFlows && mode === 'login' && (
          <p className="text-center text-[11px]">
            <Link href="/forgot" className="text-accent-400 hover:underline">
              نسيت الباسورد؟
            </Link>
          </p>
        )}
        <p className="text-center text-[11px] leading-5 text-sand-500">
          {emailFlows
            ? 'بنبعتلك رابط تأكيد على إيميلك، والدفعات بتشتغل حتى قبل ما تأكده. الباسورد متخزن مشفّر (scrypt).'
            : 'استرجاع الباسورد بالإيميل مش متاح على النسخة دي، وتأكيد الإيميل كمان مش شغال. الباسورد متخزن مشفّر (scrypt)، وتقدر تغيّره في أي وقت من صفحة حسابك وانت داخل.'}{' '}
          <Link href="/" className="text-accent-400 hover:underline">
            رجوع
          </Link>
        </p>
      </form>
    </div>
  );
}
