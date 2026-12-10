import type { Metadata } from 'next';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { SiteNav } from '@/components/SiteNav';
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
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 sm:px-6">
          <header className="glass-bar sticky top-0 z-30 -mx-4 mb-4 border-b border-[#E2DACA] px-4 py-3 sm:-mx-6 sm:px-6">
            <div className="flex items-center justify-between gap-4">
              <Link href="/" className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-mint-500 text-lg font-bold text-ink-950">
                  م
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-base font-bold">ميزان</span>
                  <span className="text-[11px] text-sand-500">ذكاء جودة الداتا العربية</span>
                </span>
              </Link>
              <SiteNav signedIn={Boolean(user)} />
            </div>
          </header>
          <main className="flex-1 py-6 sm:py-10">{children}</main>
          <footer className="border-t border-[#E2DACA] py-6 text-xs text-sand-500">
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
