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
  adminUrl: (production ? required('ADMIN_URL') : process.env.ADMIN_URL || 'http://localhost:3000').replace(/\/$/, ''),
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
  inviteMs: 72 * 60 * MINUTE,
};
