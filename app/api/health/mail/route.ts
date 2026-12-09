import { NextRequest, NextResponse } from 'next/server';
import { logError } from '@/lib/log';
import { mailProvider, mailSender, sendMail, testMail, verifyMailer } from '@/lib/email';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Mail check for the owner, guarded by CRON_SECRET. `mode=verify` (the default) only opens the
 * connection and authenticates, so the credentials can be proven without sending anybody mail.
 * `mode=send` sends one test message to `to` (default: the sender address itself).
 */
export async function GET(req: NextRequest) {
  // CRON_SECRET is the project secret Vercel already injects; MAIL_CHECK_TOKEN is an optional
  // extra one so the mail check can be run without touching the cron secret.
  const accepted = [process.env.CRON_SECRET, process.env.MAIL_CHECK_TOKEN].filter(Boolean) as string[];
  const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!accepted.length || !accepted.includes(auth)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const mode = url.searchParams.get('mode') === 'send' ? 'send' : 'verify';
  const provider = mailProvider();
  const sender = mailSender();
  if (provider === 'none') {
    return NextResponse.json({ ok: false, provider, error: 'not_configured' }, { status: 503 });
  }
  try {
    if (mode === 'verify') {
      const res = await verifyMailer();
      return NextResponse.json(
        { ok: res.sent, provider, mode, sender: sender.email, name: sender.name, error: res.reason },
        { status: res.sent ? 200 : 502 }
      );
    }
    const to = url.searchParams.get('to') || sender.email;
    const res = await sendMail({ to, ...testMail() });
    return NextResponse.json(
      { ok: res.sent, provider, mode, sender: sender.email, name: sender.name, to, id: res.id, error: res.reason },
      { status: res.sent ? 200 : 502 }
    );
  } catch (error) {
    logError('health.mail', error);
    return NextResponse.json({ ok: false, provider, error: (error as Error).message }, { status: 500 });
  }
}
