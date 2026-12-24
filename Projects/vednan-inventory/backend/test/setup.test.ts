/** The command that makes the first administrator of a new clinic, run as it is run on the server. */
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { connect } from '../src/db/client.ts';

const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
let dir = '';
let env: Record<string, string> = {};
const setup = (...args: string[]) => run(process.execPath, ['--import', 'tsx', 'src/setup.ts', ...args], { cwd: root, env: { ...process.env, ...env } });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vednan-setup-'));
  env = { DATABASE_URL: `pglite://${dir}/db`, APP_KEY: Buffer.alloc(32, 7).toString('base64'), NODE_ENV: 'test' };
});
afterAll(() => rm(dir, { recursive: true, force: true }));

it('makes the first administrator, who can sign in with the printed password, and only the first', async () => {
  const person = ['--name', 'Dr. (DENT) Ama Owusu', '--username', 'aowusu', '--email', 'ama@example.com'];
  await expect(setup('--name', 'Ama', '--username', 'AO', '--email', 'ama@example.com')).rejects.toThrow(/username/);

  const { stdout } = await setup(...person);
  const password = /One-time password: (\S+)/.exec(stdout)![1]!;

  const config = loadConfig(env);
  const handle = await connect(config.databaseUrl);
  const app = await buildApp({ db: handle.db, config });
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin: config.webOrigins[0]! }, payload: { method: 'password', username: 'aowusu', password } });
  expect(res.statusCode).toBe(200);
  expect(res.json().user).toMatchObject({ name: 'Dr. (DENT) Ama Owusu', role: 'admin', mustChangeSecret: true });
  await app.close();
  await handle.close();

  await expect(setup(...person)).rejects.toThrow(/already exists/);
}, 60_000);
