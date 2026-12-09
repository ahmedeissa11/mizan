import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { findUserByEmail, normalizeEmail, validEmail } from '@/lib/auth';
import { issueEmailToken, TOKEN_TTL_MINUTES } from '@/lib/emailTokens';
import { APP_URL, mailerConfigured, sendMail, resetMail } from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (!mailerConfigured()) {
      return NextResponse.json(
        { error: 'إرسال الإيميل مش متظبط على السيرفر ده، فمفيش رابط استرجاع بيتبعت.' },
        { status: 503 }
      );
    }
    const email = normalizeEmail(String(body.email || ''));
    if (!validEmail(email)) return NextResponse.json({ error: 'الإيميل مش صحيح.' }, { status: 400 });

    const user = await findUserByEmail(email);
    // Same answer either way, so the page cannot be used to discover which emails have accounts.
    if (user) {
      const token = await issueEmailToken(user.id, 'reset');
      const link = `${APP_URL}/reset?token=${encodeURIComponent(token)}`;
      await sendMail({ to: email, ...resetMail(link, TOKEN_TTL_MINUTES.reset) });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError('auth/forgot', error);
  }
}
