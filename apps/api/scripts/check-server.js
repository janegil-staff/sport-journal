// apps/api/scripts/check-server.js
// Tests the settings from this computer, without printing any secrets.
//   npm run check-server                  deploy/digitalocean.yaml
//   npm run check-server -- production    deploy/production/digitalocean.yaml
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AwsClient } from 'aws4fetch';
import mongoose from 'mongoose';

const production = process.argv[2] === 'production';
const path = production ? 'deploy/production/digitalocean.yaml' : 'deploy/digitalocean.yaml';
const file = new URL(`../../../${path}`, import.meta.url);
let yaml;
try {
  yaml = readFileSync(file, 'utf8');
} catch {
  console.log(`There is no ${path}. Run: npm run deploy-files${production ? ' -- production' : ''}`);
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
else if (!settings.ADMIN_URL.startsWith('https://')) bad('ADMIN_URL must start with https://');
if (settings.APPLE_TEAM_ID && !/^[A-Z0-9]{10}$/.test(settings.APPLE_TEAM_ID)) bad('APPLE_TEAM_ID must be 10 letters and numbers');
if (settings.ANDROID_CERT_SHA256 && !/^([0-9A-F]{2}:){31}[0-9A-F]{2}(,|$)/i.test(settings.ANDROID_CERT_SHA256)) {
  bad('ANDROID_CERT_SHA256 must look like AB:CD:..., 32 pairs');
}
if (production) {
  if ('TEST_SERVER' in settings) bad('TEST_SERVER must not be set in production');
  if (!isFilled('ALERT_EMAIL')) bad('ALERT_EMAIL is not filled in');
  for (const key of ['MAIL_FROM', 'RESEND_API_KEY']) if (!(key in settings)) bad(`${key} is missing`);
  if (settings.BACKUP_BUCKET === settings.SPACES_BUCKET) bad('Backup: must be in another bucket than the files');
  if (settings.BACKUP_KEY === settings.SPACES_KEY) bad('Backup: must have its own key');
}
for (const key of ['MAIL_FROM', 'RESEND_API_KEY']) {
  if (key in settings && !isFilled(key)) bad(`${key} is not filled in. Fill it in, or delete MAIL_FROM and RESEND_API_KEY`);
}

// Storage
async function checkStorage(label, prefix) {
  const [endpointKey, bucketKey, idKey, secretKey] = ['ENDPOINT', 'BUCKET', 'KEY', 'SECRET'].map((key) => `${prefix}_${key}`);
  const missing = [endpointKey, bucketKey, idKey, secretKey].filter((key) => !isFilled(key));
  if (missing.length) return bad(`${label}: ${missing.join(', ')} not filled in`);

  const endpoint = settings[endpointKey].replace(/\/$/, '');
  if (new URL(endpoint).hostname.startsWith(`${settings[bucketKey]}.`)) {
    return bad(`${label}: ${endpointKey} must not have the bucket name in front`);
  }
  const client = new AwsClient({
    accessKeyId: settings[idKey],
    secretAccessKey: settings[secretKey],
    service: 's3',
    region: 'us-east-1',
    retries: 0,
  });
  const url = `${endpoint}/${settings[bucketKey]}/check/${randomBytes(8).toString('hex')}`;
  const content = randomBytes(64);

  const saved = await client.fetch(url, { method: 'PUT', body: content });
  if (!saved.ok) {
    const reason = (await saved.text()).match(/<Code>(\w+)<\/Code>/)?.[1] ?? '';
    return bad(`${label}: could not save a file (${saved.status} ${reason})`);
  }
  const loaded = await client.fetch(url);
  const same = loaded.ok && Buffer.from(await loaded.arrayBuffer()).equals(content);
  const open = (await fetch(url)).ok;
  const removed = await client.fetch(url, { method: 'DELETE' });
  const gone = await client.fetch(url, { method: 'HEAD' });

  if (!same) return bad(`${label}: could not read the file back`);
  if (!removed.ok) return bad(`${label}: could not delete the file. The key needs Read/Write/Delete`);
  if (gone.status !== 404) return bad(`${label}: a missing file gives ${gone.status}, not 404. The key must be able to list files`);
  if (open) return bad(`${label}: files can be opened without a key. The bucket must be private`);
  return ok(`${label}: saved, read and deleted a test file in ${settings[bucketKey]}`);
}

// Database
async function checkDatabase() {
  if (!isFilled('MONGODB_URI')) return bad('Database: MONGODB_URI is not filled in');
  if (/[<>]|PASSWORD/.test(settings.MONGODB_URI)) return bad('Database: put the real password in MONGODB_URI');
  await mongoose.connect(settings.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const { name, db } = mongoose.connection;
  if (name === 'test') return bad('Database: add /sportjournal before the question mark in MONGODB_URI');
  if (production) {
    // The filter matches nothing, so this changes nothing even if it is allowed
    const nothing = { _id: new mongoose.Types.ObjectId() };
    for (const name of ['auditlogs', 'overrides', 'deletions', 'notes']) {
      const attempts = [() => db.collection(name).updateOne(nothing, { $set: { checked: true } })];
      if (name !== 'notes') attempts.push(() => db.collection(name).deleteOne(nothing));
      for (const attempt of attempts) {
        const allowed = await attempt().then(() => true, () => false);
        if (allowed) return bad(`Database: the user can change ${name}. Use the role in PRODUCTION.md`);
      }
      await db.collection(name).findOne(nothing);
    }
    return ok(`Database: the access log and signed notes in ${name} can't be changed`);
  }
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
const checks = [['Storage', () => checkStorage('Storage', 'SPACES')], ['Database', checkDatabase]];
if (production) checks.push(['Backup', () => checkStorage('Backup', 'BACKUP')]);
for (const [name, check] of checks) {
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
