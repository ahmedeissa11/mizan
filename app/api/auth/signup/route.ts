import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { createUser, findUserByEmail, normalizeEmail, startSession, validEmail } from '@/lib/auth';
import { issueEmailToken, TOKEN_TTL_MINUTES } from '@/lib/emailTokens';
import { APP_URL, mailerConfigured, sendMail, verificationMail } from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email || ''));
    const password = String(body.password || '');
    const name = body.name ? String(body.name).slice(0, 80) : null;

    if (!validEmail(email)) return NextResponse.json({ error: 'الإيميل مش صحيح.' }, { status: 400 });
    if (password.length < 8) return NextResponse.json({ error: 'الباسورد لازم 8 حروف على الأقل.' }, { status: 400 });

    const existing = await findUserByEmail(email);
    if (existing) return NextResponse.json({ error: 'الإيميل ده متسجل بالفعل. جرّب تسجيل الدخول.' }, { status: 409 });

    const user = await createUser(email, password, name);
    await startSession(user.id);

    if (!mailerConfigured()) {
      return NextResponse.json(
        { user, verification: { sent: false, reason: 'not_configured' } },
        { status: 201 }
      );
    }

    const token = await issueEmailToken(user.id, 'verify');
    const link = `${APP_URL}/verify?token=${encodeURIComponent(token)}`;
    const mail = await sendMail({ to: email, ...verificationMail(link, TOKEN_TTL_MINUTES.verify) });

    return NextResponse.json(
      { user, verification: { sent: mail.sent, reason: mail.reason ?? null } },
      { status: 201 }
    );
  } catch (error) {
    return serverError('auth/signup', error);
  }
}
