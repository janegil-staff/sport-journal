// apps/api/scripts/deploy-files.js
// Writes the settings for the test server to the deploy folder, with new random keys.
// The folder is not in git. Usage, from the top folder: npm run deploy-files
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('../../../deploy/', import.meta.url));
if (existsSync(folder)) {
  console.error('The deploy folder already exists. New keys would lock out the data that is already stored.');
  console.error('Delete the folder yourself if you are sure you want to start over.');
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
  ['TEST_SERVER', '1'],
  ['CLIENT_IP_HEADER', 'do-connecting-ip'],
  ['TRUST_PROXY', '1'],
  ['PORT', '4000'],
  ['ADMIN_URL', 'https://FILL-IN.vercel.app'],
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
const env = ([key, value], secret) =>
  `      - key: ${key}\n        value: ${JSON.stringify(value)}\n        scope: RUN_TIME\n${secret ? '        type: SECRET\n' : ''}`;

mkdirSync(folder, { mode: 0o700 });
writeFileSync(
  `${folder}digitalocean.yaml`,
  `# deploy/digitalocean.yaml
# Fill in every FILL-IN, then: doctl apps create --spec deploy/digitalocean.yaml
name: sportjournal-test-api
region: ams
services:
  - name: api
    github:
      repo: ${githubRepo() ?? 'FILL-IN/FILL-IN'}
      branch: main
      deploy_on_push: true
    dockerfile_path: Dockerfile
    source_dir: /
    http_port: 4000
    instance_count: 1
    instance_size_slug: apps-s-1vcpu-1gb-fixed
    health_check:
      http_path: /health
    envs:
${settings.map((entry) => env(entry, false)).join('')}${secrets.map((entry) => env(entry, true)).join('')}`,
  { mode: 0o600 }
);
writeFileSync(
  `${folder}vercel.env`,
  `# deploy/vercel.env
# Paste into the environment variables of the Vercel project
API_URL=https://FILL-IN.ondigitalocean.app
INTERNAL_KEY=${internalKey}
`,
  { mode: 0o600 }
);
console.log('Made deploy/digitalocean.yaml and deploy/vercel.env. See DEPLOY.md for what to fill in.');
