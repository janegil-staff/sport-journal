// apps/api/src/middleware/rateLimit.js
import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { config } from '../config.js';

const digest = (text) => createHash('sha256').update(text).digest();

// Everyone using the web admin reaches the API through the same server. That server
// proves itself with the internal key and passes on the visitor's own address.
function clientAddress(req) {
  const key = req.get('x-internal-key');
  const address = req.get('x-client-ip');
  const trusted = config.internalKey && key && timingSafeEqual(digest(key), digest(config.internalKey));
  if (trusted && isIP(address ?? '')) return address;
  const fromHost = config.clientIpHeader && req.get(config.clientIpHeader);
  return isIP(fromHost || '') ? fromHost : req.ip;
}

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(clientAddress(req)),
  handler: (req, res) => res.status(429).json({ code: 'TOO_MANY_ATTEMPTS' }),
});
