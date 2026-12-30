// apps/api/src/middleware/federation.js
import { HttpError } from '../lib/errors.js';

// The federation always comes from the signed-in admin, never from the request
export function ownFederation(req, res, next) {
  if (req.user.federations.length !== 1) throw new HttpError(403, 'NOT_ALLOWED');
  [req.federationId] = req.user.federations;
  next();
}
