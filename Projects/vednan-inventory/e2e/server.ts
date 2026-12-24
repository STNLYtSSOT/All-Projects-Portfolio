/**
 * The real API for the browser tests: a brand-new PGlite database each run, the real
 * migrations, and one person per role with known secrets. Nothing here is a mock.
 *
 *   admins ama and adwoa, manager kwame   password E2E_PASSWORD + authenticator (TOTP_SECRET)
 *   storekeeper efua, accounts yaw, viewer akosua   PIN E2E_PIN, browser approved per test run
 */
import { rmSync } from 'node:fs';
import { buildApp } from '../backend/src/app.ts';
import { loadConfig } from '../backend/src/config.ts';
import { connect, migrate, schema as s } from '../backend/src/db/client.ts';
import { encrypt, hashSecret } from '../backend/src/lib/crypto.ts';
import { pusherFor } from '../backend/src/lib/push.ts';
import { E2E_PASSWORD, E2E_PIN, PEOPLE, TOTP_SECRET } from './people.ts';

const dir = new URL('./.data/', import.meta.url).pathname;
rmSync(dir, { recursive: true, force: true });
const url = `pglite://${dir}`;
const config = loadConfig({
  NODE_ENV: 'test',
  PORT: process.env.E2E_API_PORT ?? '3100',
  HOST: '127.0.0.1',
  DATABASE_URL: url,
  APP_KEY: Buffer.alloc(32, 9).toString('base64'),
  WEB_ORIGIN: process.env.E2E_WEB_ORIGIN ?? 'http://localhost:5180',
  LOGIN_LIMIT_PER_MINUTE: '1000',
  // These tests do in a minute what a person does in a day. The limit itself is tested in backend/test.
  REQUEST_LIMIT_PER_MINUTE: '10000',
  BACKUP_HOUR: 'off',
});
const handle = await connect(url);
await migrate(handle, url);
const { db } = handle;

const [admin] = await db
  .insert(s.users)
  .values({ name: 'Ama Owusu', username: 'ama', role: 'admin', email: 'ama@example.com', passwordHash: await hashSecret(E2E_PASSWORD), totpSecretEnc: encrypt(config.appKey, TOTP_SECRET), mustChangeSecret: false })
  .returning();
for (const p of PEOPLE.filter((x) => x.username !== 'ama')) {
  const password = p.role === 'manager' || p.role === 'admin';
  await db.insert(s.users).values({
    name: p.name,
    username: p.username,
    role: p.role,
    email: password ? `${p.username}@example.com` : null,
    passwordHash: password ? await hashSecret(E2E_PASSWORD) : null,
    totpSecretEnc: password ? encrypt(config.appKey, TOTP_SECRET) : null,
    pinHash: password ? null : await hashSecret(E2E_PIN),
    mustChangeSecret: false,
    createdBy: admin!.id,
  });
}
await db.insert(s.locations).values({ name: 'Main store', type: 'store', createdBy: admin!.id });

// Notifications are made as always, but never leave this computer.
const push = pusherFor(config, console.warn, { post: async () => 201 });
const app = await buildApp({ db, config, push });
const stop = async () => {
  await app.close();
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
await app.listen({ port: config.port, host: config.host });
