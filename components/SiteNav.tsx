'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const LINKS = [
  { href: '/overview', label: 'لوحة التحكم' },
  { href: '/', label: 'الرئيسية' },
  { href: '/methodology', label: 'المنهجية' },
  { href: '/walkthrough', label: 'جولة' },
  { href: '/docs', label: 'API' }
];

export function SiteNav({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const links = [...LINKS, signedIn ? { href: '/account', label: 'حسابي' } : { href: '/login', label: 'دخول' }];

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <nav className="hidden items-center gap-1 text-sm sm:flex">
        {links.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-lg px-3 py-2 transition-colors ${
                active ? 'font-semibold text-sand-100' : 'text-sand-400 hover:bg-[#F1EAD9] hover:text-sand-100'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        aria-label="القائمة"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD3BE] bg-[#FDFBF6] sm:hidden"
      >
        <span className="relative block h-[9px] w-[15px]">
          <span className={`absolute inset-x-0 top-0 h-[1.5px] bg-sand-200 transition-transform ${open ? 'translate-y-[4px] rotate-45' : ''}`} />
          <span className={`absolute inset-x-0 bottom-0 h-[1.5px] bg-sand-200 transition-transform ${open ? '-translate-y-[4px] -rotate-45' : ''}`} />
        </span>
      </button>

      {open ? (
        <div className="absolute inset-x-0 top-full border-b border-[#E2DACA] bg-[#FBF8F1] px-4 py-2 shadow-[0_18px_30px_-24px_rgba(27,36,33,0.6)] sm:hidden">
          {links.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`block border-b border-[#EDE5D4] py-3 text-sm last:border-0 ${
                  active ? 'font-semibold text-sand-100' : 'text-sand-400'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </>
  );
}
