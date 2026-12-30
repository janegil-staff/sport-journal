// apps/api/src/lib/crypto.js
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { config } from '../config.js';

const scrypt = promisify(scryptCallback);
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, 32, SCRYPT);
  return `${salt.toString('base64')}.${hash.toString('base64')}`;
}

// Used when the user doesn't exist, so both cases take the same time
const missingUserHash = `${randomBytes(16).toString('base64')}.${randomBytes(32).toString('base64')}`;

export async function verifyPassword(password, stored) {
  const [salt, expected] = (stored ?? missingUserHash).split('.').map((part) => Buffer.from(part, 'base64'));
  const actual = await scrypt(password.normalize('NFKC'), salt, 32, SCRYPT);
  return timingSafeEqual(actual, expected) && Boolean(stored);
}

// Random tokens go to the client. Only their hash is stored.
export const createToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

// For files. The id is tied to the content, so two files can't be swapped in storage.
export function encryptBytes(bytes, id) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.encryptionKey, iv);
  cipher.setAAD(Buffer.from(String(id)));
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

export function decryptBytes(bytes, id) {
  const decipher = createDecipheriv('aes-256-gcm', config.encryptionKey, bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(String(id)));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}

export function encrypt(text) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.encryptionKey, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64')).join('.');
}

export function decrypt(value) {
  const [iv, tag, data] = value.split('.').map((part) => Buffer.from(part, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', config.encryptionKey, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
