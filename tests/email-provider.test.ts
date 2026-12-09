import { afterEach, describe, expect, it } from 'vitest';
import { mailProvider, mailSender, mailerConfigured, sendMail, verificationMail } from '../lib/email';

const saved = { ...process.env };

function setEnv(env: Record<string, string | undefined>) {
  for (const key of ['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'BREVO_API_KEY', 'MAIL_FROM', 'MAIL_FROM_NAME']) {
    delete process.env[key];
  }
  Object.assign(process.env, env);
}

afterEach(() => {
  process.env = { ...saved };
});

describe('mail transport selection', () => {
  it('is unconfigured when neither transport has credentials', async () => {
    setEnv({});
    expect(mailProvider()).toBe('none');
    expect(mailerConfigured()).toBe(false);
    // Nothing is attempted on the network, and the caller is told why.
    expect(await sendMail({ to: 'x@example.org', ...verificationMail('https://example.org/v', 30) })).toEqual({
      sent: false,
      reason: 'not_configured'
    });
  });

  it('prefers Gmail SMTP once the account and the app password are set', () => {
    setEnv({ GMAIL_USER: 'aeissa869@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' });
    expect(mailProvider()).toBe('gmail_smtp');
    expect(mailerConfigured()).toBe(true);
  });

  it('sends as the Gmail account under the Mizan name, whatever MAIL_FROM says', () => {
    setEnv({
      GMAIL_USER: 'aeissa869@gmail.com',
      GMAIL_APP_PASSWORD: 'abcdefghijklmnop',
      MAIL_FROM: 'something@else.test',
      MAIL_FROM_NAME: 'Mizan'
    });
    // Gmail rewrites From to the authenticated account, so the sender has to be that account.
    expect(mailSender()).toEqual({ name: 'Mizan', email: 'aeissa869@gmail.com' });
  });

  it('keeps Brevo as the fallback when only the API key is set', () => {
    setEnv({ BREVO_API_KEY: 'key' });
    expect(mailProvider()).toBe('brevo');
    expect(mailSender().email).toBe(process.env.MAIL_FROM || 'aeissa869@gmail.com');
  });

  it('never exposes the app password', () => {
    setEnv({ GMAIL_USER: 'aeissa869@gmail.com', GMAIL_APP_PASSWORD: 'supersecretpass' });
    expect(JSON.stringify(mailSender())).not.toContain('supersecretpass');
  });
});
