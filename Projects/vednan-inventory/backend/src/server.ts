/** Starts the API: reads settings, applies migrations, listens. */
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { connect, migrate } from './db/client.ts';

const config = loadConfig();
const handle = await connect(config.databaseUrl);
await migrate(handle, config.databaseUrl);
const app = await buildApp({ db: handle.db, config });

const stop = async () => {
  await app.close();
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

await app.listen({ port: config.port, host: config.host });
