import type { Metadata } from 'next';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import './globals.css';

export const metadata: Metadata = {
  title: 'ميزان — منصة ذكاء جودة للداتا العربية',
  description:
    'منصة ذكاء جودة للداتا العربية: بتفحص دفعة نصوص أو صوت وترانسكريبت، وتطلع تقرير جودة بأرقام وأسباب واضحة لكل سطر.',
  robots: { index: true, follow: true }
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 sm:px-6">
          <header className="glass-bar sticky top-0 z-30 -mx-4 mb-4 flex items-center justify-between gap-4 border-b border-white/[0.08] px-4 py-3 sm:-mx-6 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-mint-500 text-lg font-bold text-ink-950">
                م
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-base font-bold">ميزان</span>
                <span className="text-[11px] text-sand-500">ذكاء جودة الداتا العربية</span>
              </span>
            </Link>
            <nav className="nav-scroll flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-sm">
              <Link href="/overview" className="rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white">
                لوحة التحكم
              </Link>
              <Link href="/" className="rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white">
                الرئيسية
              </Link>
              <Link href="/methodology" className="rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white">
                المنهجية
              </Link>
              <Link href="/walkthrough" className="hidden rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white sm:block">
                مثال
              </Link>
              <Link href="/docs" className="hidden rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white sm:block">
                API
              </Link>
              {user ? (
                <Link href="/account" className="rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white">
                  حسابي
                </Link>
              ) : (
                <Link href="/login" className="rounded-lg px-3 py-2 text-sand-300 hover:bg-white/5 hover:text-white">
                  دخول
                </Link>
              )}
            </nav>
          </header>
          <main className="flex-1 py-6 sm:py-10">{children}</main>
          <footer className="border-t border-white/10 py-6 text-xs text-sand-500">
            <p>
              ميزان — كل الفحوصات حتمية (deterministic) وبدون أي موديل مدفوع. الأرقام قابلة للتفسير: كل سطر بيوريك السبب
              والوزن اللي نزّل درجته.
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}
