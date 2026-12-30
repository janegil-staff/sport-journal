// apps/api/src/middleware/access.js
import { HttpError } from '../lib/errors.js';
import { activeAccesses } from '../services/access.js';

// Checked in the database on every request, so expiry and blocking work immediately
export function requireAccess(right) {
  return async (req, res, next) => {
    req.accesses = await activeAccesses(req.user._id, right);
    if (!req.accesses.length) throw new HttpError(403, 'NO_ACCESS');
    next();
  };
}
