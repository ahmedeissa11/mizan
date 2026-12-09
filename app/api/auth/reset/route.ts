import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { hashPassword } from '@/lib/auth';
import { consumeEmailToken, setPasswordForUser } from '@/lib/emailTokens';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || '');
    const password = String(body.password || '');
    if (password.length < 8) return NextResponse.json({ error: 'الباسورد الجديد لازم 8 حروف على الأقل.' }, { status: 400 });

    const result = await consumeEmailToken(token, 'reset');
    if (!result.ok) {
      const message =
        result.problem === 'expired'
          ? 'الرابط انتهت صلاحيته. اطلب رابط جديد.'
          : result.problem === 'used'
            ? 'الرابط ده اتستخدم قبل كده. اطلب رابط جديد.'
            : 'الرابط مش صحيح.';
      return NextResponse.json({ reset: false, problem: result.problem, error: message }, { status: 400 });
    }

    const hash = await hashPassword(password);
    await setPasswordForUser(result.userId, hash);
    return NextResponse.json({ reset: true });
  } catch (error) {
    return serverError('auth/reset', error);
  }
}
