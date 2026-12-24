/**
 * Copy the clinic's old Python register (its SQLite .db file) into this database.
 *
 *   npm run import:prototype -w backend -- path/to/vednan_register.db --as ama --dry-run
 *   npm run import:prototype -w backend -- path/to/vednan_register.db --as ama
 *
 * --as       the administrator the imported rows are recorded against (default: the first admin)
 * --dry-run  check the file and print what would be imported, then change nothing
 * --force    import again even though an earlier import is recorded
 */
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { formatGHS } from '@vednan/shared';
import { and, asc, eq } from 'drizzle-orm';
import { loadConfig } from './config.ts';
import { connect, migrate, schema as s } from './db/client.ts';
import { importPrototype } from './lib/prototype.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { as: { type: 'string' }, 'dry-run': { type: 'boolean' }, force: { type: 'boolean' } } });
const file = positionals[0];
if (!file || !existsSync(file)) {
  console.error('Give the path of the old register file, for example: npm run import:prototype -w backend -- vednan_register.db --dry-run');
  process.exit(1);
}

const config = loadConfig();
const handle = await connect(config.databaseUrl, 4, 0);
await migrate(handle, config.databaseUrl);
try {
  const [admin] = await handle.db
    .select({ id: s.users.id, name: s.users.name })
    .from(s.users)
    .where(and(eq(s.users.role, 'admin'), values.as ? eq(s.users.username, values.as.toLowerCase()) : undefined))
    .orderBy(asc(s.users.createdAt))
    .limit(1);
  if (!admin) throw new Error(values.as ? `No administrator with username "${values.as}".` : 'Create the first administrator with npm run setup first.');

  const r = await importPrototype(handle.db, file, { userId: admin.id, dryRun: values['dry-run'], force: values.force });
  console.log(values['dry-run'] ? 'Dry run: nothing was saved. This is what would be imported:' : `Imported, recorded against ${admin.name}:`);
  console.log(`  Suppliers   ${r.suppliers.created} new, ${r.suppliers.reused} already here`);
  console.log(`  Banks       ${r.banks.created} new`);
  console.log(`  Invoices    ${r.invoices.medication} medication, ${r.invoices.general} general, ${r.invoices.service} services`);
  console.log(`  Payments    ${r.payments.cheque} cheques (${r.payments.pendingCheques} still pending), ${r.payments.momo} MoMo, ${r.payments.cash} cash`);
  console.log(`  Total       ${formatGHS(r.total)}`);
  if (r.warnings.length) {
    console.log(`\n${r.warnings.length} things to check:`);
    for (const w of r.warnings) console.log(`  - ${w}`);
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await handle.close();
}
