import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { getCurrentUser } from '@/lib/auth';
import { isEmailVerified, issueEmailToken, TOKEN_TTL_MINUTES } from '@/lib/emailTokens';
import { APP_URL, mailerConfigured, sendMail, verificationMail } from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'لازم تسجل دخول.' }, { status: 401 });
    if (await isEmailVerified(user.id)) return NextResponse.json({ alreadyVerified: true });

    const token = await issueEmailToken(user.id, 'verify');
    const link = `${APP_URL}/verify?token=${encodeURIComponent(token)}`;
    const mail = await sendMail({ to: user.email, ...verificationMail(link, TOKEN_TTL_MINUTES.verify) });
    if (!mail.sent) {
      return NextResponse.json(
        {
          sent: false,
          error: mailerConfigured()
            ? 'مقدرناش نبعت الإيميل دلوقتي. جرّب تاني بعد شوية.'
            : 'إرسال الإيميل مش متظبط على السيرفر ده، فمفيش رابط بيتبعت.'
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ sent: true });
  } catch (error) {
    return serverError('auth/resend-verification', error);
  }
}
