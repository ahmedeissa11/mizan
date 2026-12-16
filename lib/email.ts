import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export const MAIL_FROM_EMAIL = process.env.MAIL_FROM || 'owner@example.com';
export const MAIL_FROM_NAME = process.env.MAIL_FROM_NAME || 'Mizan';
export const APP_URL = (process.env.APP_URL || 'https://mizan-arabic-data-quality.vercel.app').replace(/\/$/, '');

/**
 * Which transport sends the mail. Gmail SMTP comes first: it is the one that needs no domain and
 * no paid plan, only an app password on the owner's account. Brevo stays as the fallback so an
 * API key alone still works.
 */
export type MailProvider = 'gmail_smtp' | 'brevo' | 'none';

function gmailUser(): string {
  return (process.env.GMAIL_USER || '').trim();
}

// Google shows the app password in four groups of four; the spaces are not part of it.
function gmailAppPassword(): string {
  return (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
}

export function mailProvider(): MailProvider {
  if (gmailUser() && gmailAppPassword()) return 'gmail_smtp';
  if (process.env.BREVO_API_KEY) return 'brevo';
  return 'none';
}

export function mailerConfigured(): boolean {
  return mailProvider() !== 'none';
}

/**
 * The address and display name the recipient sees. Gmail always rewrites From to the account that
 * authenticated, so on the SMTP path the sender is that account carrying the Mizan display name.
 */
export function mailSender(): { name: string; email: string } {
  if (mailProvider() === 'gmail_smtp') return { name: MAIL_FROM_NAME, email: gmailUser() };
  return { name: MAIL_FROM_NAME, email: MAIL_FROM_EMAIL };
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

/**
 * A fresh transport per send. Cloudflare Workers binds a socket to the request that opened it, so a
 * transport cached in module scope would hand a dead SMTP connection to the next request and the
 * send would hang until the runtime cancels the request. nodemailer opens and closes its own
 * connection for each message anyway, so nothing is lost by not keeping it.
 */
function gmailTransporter(): Transporter {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: gmailUser(), pass: gmailAppPassword() },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000
  });
}

/** Checks the credentials without sending anything. */
export async function verifyMailer(): Promise<MailResult> {
  const provider = mailProvider();
  if (provider === 'none') return { sent: false, reason: 'not_configured' };
  if (provider === 'brevo') return { sent: false, reason: 'brevo_has_no_verify' };
  try {
    await gmailTransporter().verify();
    return { sent: true };
  } catch (error) {
    return { sent: false, reason: (error as Error).message };
  }
}

export async function sendMail(message: MailMessage): Promise<MailResult> {
  const provider = mailProvider();
  if (provider === 'none') return { sent: false, reason: 'not_configured' };
  if (provider === 'brevo') return sendViaBrevo(message);
  return sendViaGmail(message);
}

async function sendViaGmail(message: MailMessage): Promise<MailResult> {
  const sender = mailSender();
  try {
    const info = await gmailTransporter().sendMail({
      from: { name: sender.name, address: sender.email },
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html
    });
    return { sent: true, id: info.messageId };
  } catch (error) {
    return { sent: false, reason: (error as Error).message };
  }
}

async function sendViaBrevo(message: MailMessage): Promise<MailResult> {
  const sender = mailSender();
  try {
    const res = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY as string,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: JSON.stringify({
        sender: { name: sender.name, email: sender.email },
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

export function testMail(): Omit<MailMessage, 'to'> {
  return {
    subject: 'ميزان: الإيميل شغال',
    text: 'دي رسالة تجربة من ميزان. لو وصلتك، يبقى إرسال الإيميل شغال تمام وإيميلات تأكيد الحساب واسترجاع الباسورد هتوصل.',
    html: `<div dir="rtl" style="font-family:system-ui,sans-serif;line-height:1.7">
<p>دي رسالة تجربة من ميزان.</p>
<p>لو وصلتك، يبقى إرسال الإيميل شغال تمام، وإيميلات تأكيد الحساب واسترجاع الباسورد هتوصل عادي.</p>
</div>`
  };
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
