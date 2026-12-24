/**
 * Take or restore a backup by hand.
 *
 *   npm run backup -w backend                      writes BACKUP_DIR/vednan-<date>.json.gz.enc (and the bucket copy, if set)
 *   npm run restore -w backend -- <file> --yes     loads it into an EMPTY database (DATABASE_URL)
 *
 * Files are encrypted with APP_KEY: restore with the same APP_KEY the backup was made with.
 *
 * To test a restore without touching the live database, point DATABASE_URL at a
 * new, empty database or at pglite://./.data/restore-test first.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.ts';
import { connect, migrate, schema as s } from './db/client.ts';
import { openBackup, restoreBackup, saveBackup } from './lib/backup.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { yes: { type: 'boolean' } } });
const [command, file] = positionals;
const config = loadConfig();
const handle = await connect(config.databaseUrl, 4, 0);
await migrate(handle, config.databaseUrl);
try {
  if (command === 'backup') {
    const saved = await saveBackup(handle.db, config, new Date(), console.log);
    await handle.db.insert(s.auditLog).values({ action: 'backup', entity: 'database', after: { file: saved.name, rows: saved.rows, bytes: saved.bytes, uploaded: saved.uploaded, by: 'command line' } });
    console.log(`  ${saved.path}`);
  } else if (command === 'restore') {
    if (!file) throw new Error('Give the backup file: npm run restore -w backend -- backups/vednan-2026-12-19T0100.json.gz.enc --yes');
    if (!values.yes) throw new Error('Restoring loads every record from the file into this database. Add --yes to go ahead.');
    const r = await restoreBackup(handle.db, openBackup(config.appKey, await readFile(file)));
    await handle.db.insert(s.auditLog).values({ action: 'restore', entity: 'database', after: { file: file.split(/[\\/]/).pop(), rows: r.rows, backupTakenAt: r.createdAt } });
    console.log(`Restored ${r.rows} rows from the backup taken ${r.createdAt}. Everyone needs to sign in again.`);
  } else {
    throw new Error('Use "backup" or "restore <file> --yes".');
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await handle.close();
}
