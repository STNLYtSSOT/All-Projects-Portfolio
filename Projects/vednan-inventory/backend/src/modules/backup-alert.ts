/**
 * The email every administrator gets when the nightly backup could not be made or copied to the
 * bucket. The server tries again every 10 minutes, so it goes out at most once a day.
 */
import { eq, sql } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Mailer } from '../lib/mail.ts';
import { adminEmails, letter, whenText } from './admin-mail.ts';
import { loadSettings } from './settings-store.ts';

const LAST_SENT_KEY = 'backupAlertLastSent';

export async function sendBackupAlert(db: Db, send: Mailer, now = new Date()): Promise<'sent' | 'recently_sent' | 'nobody'> {
  const to = await adminEmails(db);
  if (!to.length) return 'nobody';
  const today = now.toISOString().slice(0, 10);
  const claimed = await db
    .insert(s.settings)
    .values({ key: LAST_SENT_KEY, value: today })
    .onConflictDoUpdate({ target: s.settings.key, set: { value: today, updatedAt: now.toISOString() }, setWhere: sql`${s.settings.value} <> ${JSON.stringify(today)}::jsonb` })
    .returning({ key: s.settings.key });
  if (!claimed.length) return 'recently_sent';
  try {
    await send(
      letter({
        clinic: (await loadSettings(db)).clinicName,
        to,
        subject: 'the nightly backup failed',
        heading: 'The nightly backup failed',
        first: `The safety copy of the records could not be made on ${whenText(now)}. The app itself works as usual and no records are lost.`,
        next: [
          'It is tried again every 10 minutes until it works. The audit log shows “Backup” once it has.',
          'If you get this email two days in a row, ask whoever looks after the app to check the server log and the storage on Cloudflare (R2).',
        ],
      }),
    );
    return 'sent';
  } catch (err) {
    // Not delivered, so the next try may send it.
    await db.delete(s.settings).where(eq(s.settings.key, LAST_SENT_KEY));
    throw err;
  }
}
