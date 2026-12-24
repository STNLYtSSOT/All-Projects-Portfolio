/** The emails that remind the administrators to renew the web address. */
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import * as s from '../src/db/schema.ts';
import type { Email, Mailer } from '../src/lib/mail.ts';
import { runRenewalReminder } from '../src/modules/renewal-reminder.ts';
import { saveSettings } from '../src/modules/settings-store.ts';
import { addUser, adminWithMfa, config, db, useApi, type Browser } from './harness.ts';

useApi();

const sent: Email[] = [];
const send: Mailer = async (e) => void sent.push(e);
const run = (day: string, hour = '08', mail = send) => runRenewalReminder(db, config, mail, new Date(`${day}T${hour}:00:00Z`));
let admin: Browser;

it('goes to every active administrator, once for each step, without any alert settings', async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  await addUser('kofi', 'admin');
  await addUser('esi', 'manager');
  const gone = await addUser('yaw', 'admin');
  await db.update(s.users).set({ isActive: false }).where(eq(s.users.id, gone.id));

  expect(await run('2027-10-24')).toBe('not_due');
  expect(await run('2027-10-25', '06')).toBe('not_due');
  expect((await Promise.all([run('2027-10-25'), run('2027-10-25')])).sort()).toEqual(['not_due', 'sent']);
  expect(await run('2027-10-26')).toBe('not_due');
  expect(sent).toHaveLength(1);
  expect(sent[0]!.to.sort()).toEqual(['ama@example.com', 'kofi@example.com']);
  expect(sent[0]!.subject).toBe('Vednan Medical Centre: renew the web address, 60 days left');
  expect(sent[0]!.text).toContain('Renew the web address by 24 December 2027');
});

it('tries again after a failure, and catches up with one email after days without the server', async () => {
  await expect(run('2027-11-24', '08', () => Promise.reject(new Error('mail is down')))).rejects.toThrow('mail is down');
  expect(await run('2027-11-24')).toBe('sent');
  expect(await run('2027-12-18')).toBe('sent');
  expect(sent.at(-1)!.subject).toContain('6 days left');
  expect(await run('2027-12-19')).toBe('not_due');
  expect(await run('2027-12-23')).toBe('sent');
  expect(sent.at(-1)!.subject).toContain('1 day left');
  expect(await run('2027-12-25')).toBe('not_due');
});

it('stops when the new date is entered, and starts again before that one', async () => {
  const [me] = await db.select().from(s.users).where(eq(s.users.username, 'ama'));
  await saveSettings(db, { webAddressExpiresOn: '2028-12-24' }, me!.id);
  expect(await run('2027-12-24')).toBe('not_due');
  expect(await run('2028-10-25')).toBe('sent');
});

it('refuses a wrong date, and puts the change in the audit log', async () => {
  const year = new Date().getUTCFullYear();
  for (const bad of ['2020-01-01', `${year + 45}-12-24`]) {
    const res = await admin.call('updateSettings', { body: { webAddressExpiresOn: bad } });
    expect([res.status, Object.keys(res.json.error.fields)]).toEqual([400, ['webAddressExpiresOn']]);
  }
  const good = `${year + 2}-12-24`;
  expect((await admin.call('updateSettings', { body: { webAddressExpiresOn: good } })).json.webAddressExpiresOn).toBe(good);
  const log = await admin.call('listAudit', { query: { entity: 'settings' } });
  expect(log.json.data[0].after.webAddressExpiresOn).toBe(good);
});
