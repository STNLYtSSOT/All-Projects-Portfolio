/** What the emails to the administrators have in common: who gets them, and how they look. */
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import { esc, type Email } from '../lib/mail.ts';

/** The email address of everyone who runs the app now. */
export async function adminEmails(db: Db): Promise<string[]> {
  const admins = await db
    .select({ email: s.users.email })
    .from(s.users)
    .where(and(eq(s.users.role, 'admin'), eq(s.users.isActive, true), isNotNull(s.users.email)))
    .orderBy(asc(s.users.createdAt));
  return admins.map((a) => a.email!);
}

/** "24 December 2026 at 20:41". Ghana time is UTC. */
export const whenText = (at: Date) =>
  `${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}`;

interface Letter {
  clinic: string;
  to: string[];
  subject: string;
  heading: string;
  first: string;
  /** Short facts, one under the other. */
  details?: string[];
  next: string[];
  small?: string;
}

export function letter({ clinic, to, subject, heading, first, details = [], next, small }: Letter): Email {
  return {
    to,
    subject: `${clinic}: ${subject}`,
    text: [first, details.join('\n'), ...next, small].filter(Boolean).join('\n\n'),
    html: `<div style="font-family:system-ui,sans-serif;color:#2a2622;max-width:560px">
<p style="font-size:13px;color:#6b625a;margin:0">${esc(clinic)}</p>
<h2 style="margin:4px 0 12px;font-size:20px">${esc(heading)}</h2>
<p>${esc(first)}</p>
${details.length ? `<p>${details.map(esc).join('<br>')}</p>` : ''}
${next.map((n) => `<p>${esc(n)}</p>`).join('\n')}
${small ? `<p style="font-size:12px;color:#6b625a;margin-top:28px">${esc(small)}</p>` : ''}
</div>`,
  };
}
