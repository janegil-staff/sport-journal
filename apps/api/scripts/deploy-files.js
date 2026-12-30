// apps/api/scripts/deploy-files.js
// Writes the settings for a server to the deploy folder, with new random keys.
// The folder is not in git. Usage, from the top folder:
//   npm run deploy-files                  the test server, in deploy/
//   npm run deploy-files -- production    production, in deploy/production/
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const target = process.argv[2] ?? 'test';
if (!['test', 'production'].includes(target)) {
  console.error('Choose test or production');
  process.exit(1);
}
const production = target === 'production';
const path = production ? 'deploy/production/' : 'deploy/';
const folder = fileURLToPath(new URL(production ? '../../../deploy/production/' : '../../../deploy/', import.meta.url));
if (existsSync(`${folder}digitalocean.yaml`)) {
  console.error('The deploy files already exist. New keys would lock out the data that is already stored.');
  console.error('Move them away yourself if you are sure you want to start over.');
  process.exit(1);
}

function githubRepo() {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return url.match(/github\.com[:/](.+?)(\.git)?\s*$/)?.[1];
  } catch {
    return null;
  }
}

const internalKey = randomBytes(32).toString('base64url');
const settings = [
  ...(production ? [] : [['TEST_SERVER', '1']]),
  ...(production ? [['APPLE_TEAM_ID', 'FILL-IN'], ['ANDROID_CERT_SHA256', 'FILL-IN']] : []),
  ['CLIENT_IP_HEADER', 'do-connecting-ip'],
  ['TRUST_PROXY', '1'],
  ['PORT', '4000'],
  ['ADMIN_URL', production ? 'https://FILL-IN' : 'https://FILL-IN.vercel.app'],
  ['SPACES_ENDPOINT', 'https://ams3.digitaloceanspaces.com'],
  ['SPACES_BUCKET', 'FILL-IN'],
  ['MAIL_FROM', 'SportJournal <FILL-IN>'],
];
const secrets = [
  ['MONGODB_URI', 'FILL-IN'],
  ['ENCRYPTION_KEY', randomBytes(32).toString('base64')],
  ['AUDIT_KEY', randomBytes(32).toString('base64')],
  ['INTERNAL_KEY', internalKey],
  ['SPACES_KEY', 'FILL-IN'],
  ['SPACES_SECRET', 'FILL-IN'],
  ['RESEND_API_KEY', 'FILL-IN'],
];
// Only for the backup job, so the API can never delete a backup. In another city than the files.
const backupSettings = [
  ['BACKUP_ENDPOINT', 'https://fra1.digitaloceanspaces.com'],
  ['BACKUP_BUCKET', 'FILL-IN'],
  ['ALERT_EMAIL', 'FILL-IN'],
];
const backupSecrets = [
  ['BACKUP_KEY', 'FILL-IN'],
  ['BACKUP_SECRET', 'FILL-IN'],
];
const env = ([key, value], secret) =>
  `      - key: ${key}\n        value: ${JSON.stringify(value)}\n        scope: RUN_TIME\n${secret ? '        type: SECRET\n' : ''}`;

const list = (plain, secret, indent = '      ') =>
  `${plain.map((entry) => env(entry, false)).join('')}${secret.map((entry) => env(entry, true)).join('')}`.replace(/^ {6}/gm, indent);
// Production is only updated when someone chooses to, not on every push
const source = `    github:
      repo: ${githubRepo() ?? 'FILL-IN/FILL-IN'}
      branch: main
      deploy_on_push: ${!production}
    dockerfile_path: Dockerfile
    source_dir: /
`;
const egress = `# Two fixed addresses for the database's access list. A paid feature.
# Never remove this: the addresses would be lost for good.
egress:
  type: DEDICATED_IP
alerts:
  - rule: DEPLOYMENT_FAILED
  - rule: DOMAIN_FAILED
`;
const job = `jobs:
  - name: backup
${source}    kind: SCHEDULED
    schedule:
      cron: "15 2 * * *"
      time_zone: Europe/Oslo
    run_command: node scripts/backup.js
    instance_count: 1
    instance_size_slug: apps-s-1vcpu-1gb-fixed
    envs:
${list(backupSettings, backupSecrets)}`;

mkdirSync(folder, { recursive: true, mode: 0o700 });
writeFileSync(
  `${folder}digitalocean.yaml`,
  `# ${path}digitalocean.yaml
# Fill in every FILL-IN, then: doctl apps create --spec ${path}digitalocean.yaml
name: ${production ? 'sportjournal-api' : 'sportjournal-test-api'}
region: ams
${production ? egress : ''}envs:
${list(settings, secrets, '  ')}services:
  - name: api
${source}    http_port: 4000
    instance_count: 1
    instance_size_slug: apps-s-1vcpu-1gb-fixed
    health_check:
      http_path: /health
${production ? job : ''}`,
  { mode: 0o600 }
);
writeFileSync(
  `${folder}vercel.env`,
  `# ${path}vercel.env
# Paste into the environment variables of the Vercel project
API_URL=https://FILL-IN.ondigitalocean.app
INTERNAL_KEY=${internalKey}
`,
  { mode: 0o600 }
);
console.log(`Made ${path}digitalocean.yaml and ${path}vercel.env. See ${production ? 'PRODUCTION.md' : 'DEPLOY.md'} for what to fill in.`);
