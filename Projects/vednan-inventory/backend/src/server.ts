/** Starts the API: reads settings, applies migrations, listens. */
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { connect, migrate } from './db/client.ts';
import { backupBeforeUpdate, runNightlyBackup } from './lib/backup.ts';
import { mailerFor } from './lib/mail.ts';
import { pusherFor } from './lib/push.ts';
import { runDailyDigest } from './modules/alerts.ts';
import { sendBackupAlert } from './modules/backup-alert.ts';
import { runPhoneAlerts } from './modules/phone-alerts.ts';
import { runRenewalReminder } from './modules/renewal-reminder.ts';
import { fillTestSite } from './sample-data.ts';

const config = loadConfig();
// A database change may take minutes on years of records, so starting up has no time limit.
const starting = await connect(config.databaseUrl, 2, 0);
await backupBeforeUpdate(starting.db, config, console.log);
await migrate(starting, config.databaseUrl);
if (config.samplePassword && (await fillTestSite(starting.db, config.samplePassword))) console.log('Sample records loaded: this is the test site');
await starting.close();
const handle = await connect(config.databaseUrl, config.databaseConnections);
const push = pusherFor(config, (msg) => app.log.warn(msg));
// New alerts reach the phones a minute after a change, so that several entries in a row make one
// notification. This also works on the test site, which is awake whenever someone changes something.
let soon: NodeJS.Timeout | undefined;
const onChange = () => {
  if (soon) return;
  soon = setTimeout(() => {
    soon = undefined;
    void phones();
  }, 60_000);
  soon.unref();
};
const app = await buildApp({ db: handle.db, config, push, onChange });

// The daily alert email: checked every 10 minutes, sent once a day after DIGEST_HOUR.
const send = mailerFor(config, (msg) => app.log.info(msg));
const digest = () =>
  runDailyDigest(handle.db, config, send)
    .then((r) => r === 'sent' && app.log.info('Daily alert email sent'))
    .catch((err) => app.log.error({ err }, 'Daily alert email failed'));
// The reminder to renew the web address: a few emails in the last 60 days, after the same hour.
const renewal = () =>
  runRenewalReminder(handle.db, config, send)
    .then((r) => r === 'sent' && app.log.info('Web address renewal email sent'))
    .catch((err) => app.log.error({ err }, 'Web address renewal email failed'));
// New alerts to people's phones. The timer finds what no change announces: a batch reaching its last 30 days, or expiring.
const phones = () =>
  runPhoneAlerts(handle.db, push)
    .then((n) => n && app.log.info(`New alerts sent to ${n} phone(s)`))
    .catch((err) => app.log.error({ err }, 'Phone alerts failed'));
// The nightly backup: once a day after BACKUP_HOUR, to BACKUP_DIR and the bucket if set.
const backup = () =>
  runNightlyBackup(handle.db, config, new Date(), (msg) => app.log.info(msg)).catch((err: unknown) => {
    app.log.error({ err }, 'Nightly backup failed');
    return sendBackupAlert(handle.db, send).catch((failed: unknown) => app.log.error({ err: failed }, 'Backup failure email failed'));
  });
const jobs = () => {
  // The test site emails nobody and keeps no backups. Asking its free database every 10 minutes
  // would keep it awake and use up its monthly hours.
  if (config.samplePassword) return;
  void digest();
  void renewal();
  void phones();
  void backup();
};
const timer = setInterval(jobs, 10 * 60_000);
timer.unref();

const stop = async () => {
  clearInterval(timer);
  clearTimeout(soon);
  await app.close();
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

if (config.env === 'production') {
  if (!config.resendApiKey) app.log.warn('RESEND_API_KEY is not set: nobody is emailed when an account is locked');
  if (!config.turnstileSecret) app.log.warn('TURNSTILE_SECRET_KEY is not set: the bot check on sign-in is off');
}

await app.listen({ port: config.port, host: config.host });
jobs();
