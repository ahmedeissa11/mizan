const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export const MAIL_FROM_EMAIL = process.env.MAIL_FROM || 'aeissa869@gmail.com';
export const MAIL_FROM_NAME = process.env.MAIL_FROM_NAME || 'Mizan';
export const APP_URL = (process.env.APP_URL || 'https://mizan-arabic-data-quality.vercel.app').replace(/\/$/, '');

export function mailerConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY);
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailResult {
  sent: boolean;
  id?: string;
  reason?: string;
}

export async function sendMail(message: MailMessage): Promise<MailResult> {
  if (!mailerConfigured()) return { sent: false, reason: 'not_configured' };
  try {
    const res = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY as string,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: JSON.stringify({
        sender: { name: MAIL_FROM_NAME, email: MAIL_FROM_EMAIL },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text
      })
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { sent: false, reason: `http_${res.status}${detail ? `:${detail.slice(0, 120)}` : ''}` };
    }
    const data = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { sent: true, id: data.messageId };
  } catch (error) {
    return { sent: false, reason: (error as Error).message };
  }
}

export function verificationMail(link: string, minutes: number): Omit<MailMessage, 'to'> {
  return {
    subject: 'أكّد إيميلك في ميزان',
    text: `أهلاً،\n\nافتح الرابط ده عشان تأكّد إيميلك في ميزان:\n${link}\n\nالرابط صالح ${minutes} دقيقة وبيسشتغل مرة واحدة بس.\nلو انت مش اللي عملت الحساب، اتجاهل الرسالة دي.`,
    html: `<div dir="rtl" style="font-family:system-ui,sans-serif;line-height:1.7">
<p>أهلاً،</p>
<p>افتح الرابط ده عشان تأكّد إيميلك في ميزان:</p>
<p><a href="${link}">${link}</a></p>
<p style="color:#666">الرابط صالح ${minutes} دقيقة وبيسشتغل مرة واحدة بس.<br/>لو انت مش اللي عملت الحساب، اتجاهل الرسالة دي.</p>
</div>`
  };
}

export function resetMail(link: string, minutes: number): Omit<MailMessage, 'to'> {
  return {
    subject: 'باسورد جديد لميزان',
    text: `طلبت باسورد جديد لحسابك في ميزان.\n\nافتح الرابط ده عشان تختار باسورد جديد:\n${link}\n\nالرابط صالح ${minutes} دقيقة وبيسشتغل مرة واحدة بس.\nلو مش انت اللي طلبت، اتجاهل الرسالة دي وباسوردك هيفضل زي ما هو.`,
    html: `<div dir="rtl" style="font-family:system-ui,sans-serif;line-height:1.7">
<p>طلبت باسورد جديد لحسابك في ميزان.</p>
<p>افتح الرابط ده عشان تختار باسورد جديد:</p>
<p><a href="${link}">${link}</a></p>
<p style="color:#666">الرابط صالح ${minutes} دقيقة وبيسشتغل مرة واحدة بس.<br/>لو مش انت اللي طلبت، اتجاهل الرسالة دي وباسوردك هيفضل زي ما هو.</p>
</div>`
  };
}
