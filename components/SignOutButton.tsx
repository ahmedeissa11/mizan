'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-ghost text-xs disabled:opacity-60"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch('/api/auth/logout', { method: 'POST' });
        router.refresh();
        router.push('/');
      }}
    >
      {busy ? 'بنخرج…' : 'تسجيل الخروج'}
    </button>
  );
}
