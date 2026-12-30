// apps/api/src/config.js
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

export const config = {
  port: Number(process.env.PORT ?? 4000),
  mongoUri: required('MONGODB_URI'),
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  encryptionKey: key('ENCRYPTION_KEY'),
  auditKey: key('AUDIT_KEY'),
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT ?? 50), // per IP address per 15 minutes

  challengeMs: 5 * MINUTE,
  maxCodeAttempts: 5,
  maxPasswordAttempts: 5,
  lockMs: 15 * MINUTE,
  sessionIdleMs: 30 * MINUTE,
  sessionMaxMs: 12 * 60 * MINUTE,
  inviteMs: 72 * 60 * MINUTE,
};
