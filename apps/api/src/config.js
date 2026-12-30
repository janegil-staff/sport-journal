// apps/api/src/config.js
import { hkdfSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';

function key(name) {
  const value = Buffer.from(process.env[name] ?? '', 'base64');
  if (value.length !== 32) throw new Error(`${name} must be 32 random bytes in base64`);
  return value;
}

function required(name) {
  if (!process.env[name]) throw new Error(`${name} is missing`);
  return process.env[name];
}

const MINUTE = 60 * 1000;
const production = process.env.NODE_ENV === 'production';
// An online server for trying the system. Only takes made-up patients.
const testServer = process.env.TEST_SERVER === '1';

const encryptionKey = key('ENCRYPTION_KEY');

function spaces() {
  if (!production && !process.env.SPACES_ENDPOINT) return null;
  return {
    endpoint: required('SPACES_ENDPOINT').replace(/\/$/, ''),
    bucket: required('SPACES_BUCKET'),
    key: required('SPACES_KEY'),
    secret: required('SPACES_SECRET'),
  };
}

const adminUrl = (production ? required('ADMIN_URL') : process.env.ADMIN_URL || 'http://localhost:3000').replace(/\/$/, '');

const list = (name) => (process.env[name] ?? '').split(',').map((part) => part.trim()).filter(Boolean);

// A passkey belongs to one web address: the web admin's. The apps are allowed to use the same
// address when they are listed in the two files under /.well-known in the web admin.
function passkeys() {
  const appId = 'no.codelab.sportjournal';
  const team = process.env.APPLE_TEAM_ID ?? '';
  if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error('APPLE_TEAM_ID must be 10 letters and numbers');
  // The test app for iPhone has its own ID, see apps/mobile/app.config.js
  const appleAppId = process.env.APPLE_APP_ID || appId;
  if (!/^[A-Za-z0-9.-]+$/.test(appleAppId)) throw new Error('APPLE_APP_ID must look like no.codelab.sportjournal');
  const androidCertificates = list('ANDROID_CERT_SHA256').map((text) => text.toUpperCase());
  if (!androidCertificates.every((text) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(text))) {
    throw new Error('ANDROID_CERT_SHA256 must look like AB:CD:..., 32 pairs. Separate several with a comma');
  }
  const androidOrigins = androidCertificates.map(
    (text) => `android:apk-key-hash:${Buffer.from(text.replaceAll(':', ''), 'hex').toString('base64url')}`
  );
  return {
    domain: new URL(adminUrl).hostname,
    origins: [new URL(adminUrl).origin, ...androidOrigins], // iPhone uses the web address
    appleApps: team ? [`${team}.${appleAppId}`] : [],
    androidPackage: appId,
    androidCertificates,
  };
}

export const config = {
  testServer,
  // The header where the hosting provider puts the visitor's address, for example do-connecting-ip
  clientIpHeader: process.env.CLIENT_IP_HEADER || '',
  spaces: spaces(),
  filesFolder: process.env.FILES_FOLDER || fileURLToPath(new URL('../files', import.meta.url)), // Development only
  maxFileBytes: 15 * 1024 * 1024,
  // For finding a fødselsnummer without storing it readable
  idNumberKey: Buffer.from(hkdfSync('sha256', encryptionKey, '', 'patient-id-number', 32)),
  port: Number(process.env.PORT ?? 4000),
  mongoUri: required('MONGODB_URI'),
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  encryptionKey,
  // For checking setup codes without storing them readable
  setupCodeKey: Buffer.from(hkdfSync('sha256', encryptionKey, '', 'setup-code', 32)),
  // For the seal that shows a signed note is unchanged
  noteKey: Buffer.from(hkdfSync('sha256', key('AUDIT_KEY'), '', 'note-seal', 32)),
  auditKey: key('AUDIT_KEY'),
  // Address of the web admin, used in invitation links
  adminUrl,
  passkeys: passkeys(),
  maxPasskeys: 10,
  recentSignInMs: 10 * MINUTE, // Adding a passkey needs a sign-in this new
  // Shared with the web admin's server, see middleware/rateLimit.js
  internalKey: production ? required('INTERNAL_KEY') : process.env.INTERNAL_KEY || '',
  // Without a Resend key, development prints emails in the terminal
  resendApiKey: production && !testServer ? required('RESEND_API_KEY') : process.env.RESEND_API_KEY || '',
  mailFrom: production && !testServer ? required('MAIL_FROM') : process.env.MAIL_FROM || 'SportJournal <test@example.com>',
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT ?? 50), // per IP address per 15 minutes

  challengeMs: 5 * MINUTE,
  maxCodeAttempts: 5,
  maxSetupAttempts: 5, // Then a new invitation is needed
  maxPasswordAttempts: 5,
  lockMs: 15 * MINUTE,
  sessionIdleMs: 30 * MINUTE,
  sessionMaxMs: 12 * 60 * MINUTE,
  overrideMs: 60 * MINUTE, // How long blocked information stays open
  inviteMs: 72 * 60 * MINUTE,
};
