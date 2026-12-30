// apps/api/src/lib/validate.js
import { z } from 'zod';
import { HttpError } from './errors.js';

export function parse(schema, value) {
  const result = schema.safeParse(value ?? {});
  if (!result.success) throw new HttpError(400, 'INVALID_INPUT');
  return result.data;
}

export const id = z.string().regex(/^[a-f0-9]{24}$/);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
// One line of text, without line breaks or other control characters
export const text = z.string().trim().min(1).max(200).regex(/^\P{C}+$/u);
export const date = z.iso.date();
export const code = z.string().regex(/^\d{6}$/);
export const setupCode = z.string().regex(/^\d{8}$/);
export const token = z.string().min(1).max(200);
