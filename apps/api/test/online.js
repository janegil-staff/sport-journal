// apps/api/test/online.js
// npm run test:online  Runs the tests on the MongoDB server in apps/api/.env, for a computer
// without MongoDB. Only the address is used. The app's own database is never opened.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const stop = (text) => {
  console.error(`\n${text}\n`);
  process.exit(1);
};

let settings;
try {
  settings = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'));
} catch {
  stop('apps/api/.env was not found.');
}
if (!settings.MONGODB_URI) stop('MONGODB_URI is missing in apps/api/.env.');
if (settings.NODE_ENV === 'production') stop('apps/api/.env is for production. Never run the tests there.');

console.log(`Testing on ${new URL(settings.MONGODB_URI).hostname}, in separate databases named sportjournal_..._test.`);
console.log('This takes longer than on this computer.\n');
const { status } = spawnSync('npm', ['test'], {
  cwd: new URL('..', import.meta.url),
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, TEST_MONGODB_URI: settings.MONGODB_URI, TEST_ONLINE: '1' },
});
process.exit(status ?? 1);
