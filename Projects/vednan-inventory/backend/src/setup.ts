/**
 * First run on a new database: applies migrations, creates the main store, the
 * pharmacy counter and the first administrator, and prints their one-time password. Refuses to run
 * when an administrator already exists.
 *
 *   npm run setup -w backend -- --name "Ama Owusu" --username ama --email ama@vednan.com
 */
import { parseArgs } from 'node:util';
import { CreateUserRequest } from '@vednan/shared';
import { count, eq } from 'drizzle-orm';
import { loadConfig } from './config.ts';
import { connect, migrate, schema as s } from './db/client.ts';
import { hashSecret, tempPassword } from './lib/crypto.ts';

const { values } = parseArgs({ options: { name: { type: 'string' }, username: { type: 'string' }, email: { type: 'string' }, store: { type: 'string', default: 'Main store' }, counter: { type: 'string', default: 'Pharmacy counter' } } });
const password = tempPassword();
const input = CreateUserRequest.safeParse({ name: values.name, username: values.username, email: values.email, role: 'admin', password });
if (!input.success) {
  console.error('Give --name, --username and --email for the first administrator.');
  for (const i of input.error.issues) console.error(`  ${i.path.join('.')}: ${i.message}`);
  process.exit(1);
}

const config = loadConfig();
const handle = await connect(config.databaseUrl, 4, 0);
await migrate(handle, config.databaseUrl);
const { db } = handle;

const [admins] = await db.select({ n: count() }).from(s.users).where(eq(s.users.role, 'admin'));
if ((admins?.n ?? 0) > 0) {
  console.error('An administrator already exists. Use Users & settings in the app to add people.');
  await handle.close();
  process.exit(1);
}

const { password: _, ...person } = input.data;
const [admin] = await db
  .insert(s.users)
  .values({ ...person, email: person.email ?? null, passwordHash: await hashSecret(password), mustChangeSecret: true })
  .returning({ id: s.users.id });
const [locations] = await db.select({ n: count() }).from(s.locations);
if ((locations?.n ?? 0) === 0) {
  // One at a time: the store is created first, so it stays first in every list.
  await db.insert(s.locations).values({ name: values.store!, type: 'store', createdBy: admin!.id });
  if (values.counter) await db.insert(s.locations).values({ name: values.counter, type: 'pharmacy', createdBy: admin!.id });
}
await db.insert(s.auditLog).values({ action: 'create', entity: 'user', entityId: admin!.id, after: { username: input.data.username, role: 'admin', via: 'setup' }, userId: admin!.id });

console.log(`\nFirst administrator created: ${input.data.username}`);
console.log(`One-time password: ${password}`);
console.log('Sign in with it, choose a new password, then scan the QR code with an authenticator app.\n');
await handle.close();
