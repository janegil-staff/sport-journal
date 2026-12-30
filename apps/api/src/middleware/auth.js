// apps/api/src/middleware/auth.js
import { config } from '../config.js';
import { hashToken } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { Session } from '../models/Session.js';

export async function requireAuth(req, res, next) {
  const [type, token] = (req.get('authorization') ?? '').split(' ');
  if (type !== 'Bearer' || !token) throw new HttpError(401, 'NOT_SIGNED_IN');

  const now = Date.now();
  const session = await Session.findOneAndUpdate(
    {
      tokenHash: hashToken(token),
      expiresAt: { $gt: new Date(now) },
      lastActiveAt: { $gt: new Date(now - config.sessionIdleMs) },
    },
    { lastActiveAt: new Date(now) }
  ).populate('user');
  if (!session?.user?.active) throw new HttpError(401, 'NOT_SIGNED_IN');

  req.session = session;
  req.user = session.user;
  next();
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) throw new HttpError(403, 'NOT_ALLOWED');
    next();
  };
}
