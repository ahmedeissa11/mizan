import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { consumeEmailToken, markEmailVerified } from '@/lib/emailTokens';

export const dynamic = 'force-dynamic';

const MESSAGES: Record<string, string> = {
  unknown: 'الرابط مش معروف أو اتغيّر. اطلب رابط جديد من صفحة حسابك.',
  used: 'الرابط ده اتستخدم قبل كده. لو إيميلك لسه مش متأكد، اطلب رابط جديد.',
  expired: 'الرابط انتهت صلاحيته. اطلب رابط جديد من صفحة حسابك.',
  'wrong-purpose': 'الرابط ده مش رابط تأكيد إيميل.'
};

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || '');
    const result = await consumeEmailToken(token, 'verify');
    if (!result.ok) {
      return NextResponse.json({ verified: false, problem: result.problem, error: MESSAGES[result.problem] }, { status: 400 });
    }
    await markEmailVerified(result.userId);
    return NextResponse.json({ verified: true });
  } catch (error) {
    return serverError('auth/verify', error);
  }
}
