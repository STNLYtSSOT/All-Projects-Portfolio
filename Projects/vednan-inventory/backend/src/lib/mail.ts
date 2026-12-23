/**
 * Sending email, through Resend's HTTP API when RESEND_API_KEY is set (free for 100 a day).
 * Without a key the email is written to the server log instead, so nothing breaks in development.
 */
import type { Config } from '../config.ts';

export interface Email {
  to: string[];
  subject: string;
  text: string;
  html: string;
}
export type Mailer = (email: Email) => Promise<void>;

export const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function mailerFor(config: Config, log: (msg: string) => void): Mailer {
  if (!config.resendApiKey) return async (e) => log(`Email not sent (RESEND_API_KEY is not set). To: ${e.to.join(', ')}. Subject: ${e.subject}\n${e.text}`);
  return async (e) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.resendApiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: e.to, subject: e.subject, text: e.text, html: e.html }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Email service answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  };
}
