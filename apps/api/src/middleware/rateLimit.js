// apps/api/src/middleware/rateLimit.js
import { rateLimit } from 'express-rate-limit';
import { config } from '../config.js';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ code: 'TOO_MANY_ATTEMPTS' }),
});
