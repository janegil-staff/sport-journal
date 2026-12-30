// apps/api/src/middleware/errors.js
import { HttpError } from '../lib/errors.js';

export function notFound() {
  throw new HttpError(404, 'NOT_FOUND');
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, next) {
  if (error instanceof HttpError) return res.status(error.status).json({ ...error.data, code: error.code });
  if (error.type === 'entity.too.large') return res.status(413).json({ code: 'FILE_TOO_LARGE' });
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ code: 'INVALID_INPUT' });

  // Never log messages or request data here: they can contain health information
  console.error('Unexpected error', error.name, error.code ?? '', req.method, req.route?.path ?? '');
  if (process.env.NODE_ENV === 'development') console.error(error);
  return res.status(500).json({ code: 'UNKNOWN' });
}
