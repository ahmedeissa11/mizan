import { NextResponse } from 'next/server';
import { authenticateRequest, consumeRateLimit, type AuthKey } from './apikeys';

export interface GuardOk {
  ok: true;
  key: AuthKey;
  rate: { used: number; limit: number };
}

export interface GuardFail {
  ok: false;
  response: NextResponse;
}

export async function guard(request: Request): Promise<GuardOk | GuardFail> {
  const key = await authenticateRequest(request);
  if (!key) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'unauthorized', message: 'المفتاح مش موجود أو متلغي. ابعت Authorization: Bearer mz_live_...' },
        { status: 401, headers: { 'www-authenticate': 'Bearer' } }
      )
    };
  }
  const rate = await consumeRateLimit(key.keyId);
  if (!rate.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'rate_limited', message: `تعديت الحد: ${rate.limit} طلب في الدقيقة لكل مفتاح.`, limit: rate.limit },
        { status: 429, headers: { 'retry-after': String(rate.retryAfterSeconds) } }
      )
    };
  }
  return { ok: true, key, rate: { used: rate.used, limit: rate.limit } };
}

export function withRateHeaders(response: NextResponse, rate: { used: number; limit: number }): NextResponse {
  response.headers.set('x-ratelimit-limit', String(rate.limit));
  response.headers.set('x-ratelimit-remaining', String(Math.max(0, rate.limit - rate.used)));
  return response;
}
