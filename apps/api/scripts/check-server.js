// apps/api/scripts/check-server.js
// Tests the settings in deploy/digitalocean.yaml from this computer, without printing any secrets.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AwsClient } from 'aws4fetch';
import mongoose from 'mongoose';

const file = new URL('../../../deploy/digitalocean.yaml', import.meta.url);
let yaml;
try {
  yaml = readFileSync(file, 'utf8');
} catch {
  console.log('There is no deploy/digitalocean.yaml. Run: npm run deploy-files');
  process.exit(1);
}

const settings = {};
for (const [, key, raw] of yaml.matchAll(/- key: (\w+)\s*\n\s*value: (.*)/g)) {
  settings[key] = raw.trim().replace(/^(["'])(.*)\1$/, '$2');
}

let failed = false;
const ok = (text) => console.log(`OK       ${text}`);
const later = (text) => console.log(`LATER    ${text}`);
const bad = (text) => {
  failed = true;
  console.log(`PROBLEM  ${text}`);
};
const isFilled = (key) => Boolean(settings[key]) && !settings[key].includes('FILL-IN');

// Settings
for (const key of ['ENCRYPTION_KEY', 'AUDIT_KEY']) {
  if (Buffer.from(settings[key] ?? '', 'base64').length === 32) ok(`${key} is set`);
  else bad(`${key} is missing or damaged`);
}
if (isFilled('INTERNAL_KEY')) ok('INTERNAL_KEY is set');
else bad('INTERNAL_KEY is missing');
if (/repo: .*FILL-IN/.test(yaml)) bad('repo is not filled in');
if (!isFilled('ADMIN_URL')) later('ADMIN_URL is filled in after Vercel');
for (const key of ['MAIL_FROM', 'RESEND_API_KEY']) {
  if (key in settings && !isFilled(key)) bad(`${key} is not filled in. Fill it in, or delete MAIL_FROM and RESEND_API_KEY`);
}

// Storage
async function checkStorage() {
  const missing = ['SPACES_ENDPOINT', 'SPACES_BUCKET', 'SPACES_KEY', 'SPACES_SECRET'].filter((key) => !isFilled(key));
  if (missing.length) return bad(`Storage: ${missing.join(', ')} not filled in`);

  const endpoint = settings.SPACES_ENDPOINT.replace(/\/$/, '');
  if (new URL(endpoint).hostname.startsWith(`${settings.SPACES_BUCKET}.`)) {
    return bad('Storage: SPACES_ENDPOINT must not have the bucket name in front');
  }
  const client = new AwsClient({
    accessKeyId: settings.SPACES_KEY,
    secretAccessKey: settings.SPACES_SECRET,
    service: 's3',
    region: 'us-east-1',
    retries: 0,
  });
  const url = `${endpoint}/${settings.SPACES_BUCKET}/check/${randomBytes(8).toString('hex')}`;
  const content = randomBytes(64);

  const saved = await client.fetch(url, { method: 'PUT', body: content });
  if (!saved.ok) {
    const reason = (await saved.text()).match(/<Code>(\w+)<\/Code>/)?.[1] ?? '';
    return bad(`Storage: could not save a file (${saved.status} ${reason})`);
  }
  const loaded = await client.fetch(url);
  const same = loaded.ok && Buffer.from(await loaded.arrayBuffer()).equals(content);
  const open = (await fetch(url)).ok;
  const removed = await client.fetch(url, { method: 'DELETE' });

  if (!same) return bad('Storage: could not read the file back');
  if (!removed.ok) return bad('Storage: could not delete the file. The key needs Read/Write/Delete');
  if (open) return bad('Storage: files can be opened without a key. The bucket must be private');
  return ok(`Storage: saved, read and deleted a test file in ${settings.SPACES_BUCKET}`);
}

// Database
async function checkDatabase() {
  if (!isFilled('MONGODB_URI')) return bad('Database: MONGODB_URI is not filled in');
  if (/[<>]|PASSWORD/.test(settings.MONGODB_URI)) return bad('Database: put the real password in MONGODB_URI');
  await mongoose.connect(settings.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const { name, db } = mongoose.connection;
  if (name === 'test') return bad('Database: add /sportjournal before the question mark in MONGODB_URI');
  const collection = db.collection('connection_check');
  await collection.insertOne({ at: new Date() });
  await collection.drop();
  return ok(`Database: wrote and deleted a test entry in ${name}`);
}

const reasons = {
  AtlasError: 'wrong user name or password',
  AuthenticationFailed: 'wrong user name or password',
  Unauthorized: 'the user may not write to this database',
  MongooseServerSelectionError: 'no contact. Check Network Access in Atlas',
  MongoParseError: 'the address is not valid. Special characters in the password must be encoded',
  ENOTFOUND: 'the address was not found. Check the spelling',
};
for (const [name, check] of [['Storage', checkStorage], ['Database', checkDatabase]]) {
  try {
    await check();
  } catch (error) {
    const code = error.codeName ?? error.code ?? error.cause?.code;
    bad(`${name}: ${reasons[code] ?? reasons[error.name] ?? `failed (${code ?? error.name})`}`);
  }
}
await mongoose.disconnect();

console.log(failed ? '\nFix the problems above and run it again.' : '\nReady to create the app in App Platform.');
process.exit(failed ? 1 : 0);
