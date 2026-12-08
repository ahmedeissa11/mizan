import { NextResponse } from 'next/server';
import { startSession, upsertGoogleUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

interface TokenResponse {
  id_token?: string;
  error?: string;
  error_description?: string;
}

function decodeIdToken(idToken: string): { sub?: string; email?: string; name?: string; email_verified?: boolean } | null {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expectedState = request.headers.get('cookie')?.match(/mz_oauth_state=([^;]+)/)?.[1];
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL('/login?error=google_not_configured', origin));
  }
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL('/login?error=google_state', origin));
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: `${origin}/api/auth/google/callback`,
      grant_type: 'authorization_code'
    })
  });
  const token = (await tokenRes.json()) as TokenResponse;
  if (!tokenRes.ok || !token.id_token) {
    return NextResponse.redirect(new URL('/login?error=google_token', origin));
  }

  const profile = decodeIdToken(token.id_token);
  if (!profile?.sub || !profile.email) {
    return NextResponse.redirect(new URL('/login?error=google_profile', origin));
  }

  const user = await upsertGoogleUser({ sub: profile.sub, email: profile.email, name: profile.name ?? null });
  await startSession(user.id);

  const response = NextResponse.redirect(new URL('/account', origin));
  response.cookies.delete('mz_oauth_state');
  return response;
}
