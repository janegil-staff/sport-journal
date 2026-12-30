// apps/admin/src/lib/language.js
import 'server-only';
import { cookies, headers } from 'next/headers';
import { createTexts, isLanguage } from './translate';

export async function getTexts() {
  const saved = (await cookies()).get('language')?.value;
  if (isLanguage(saved)) return createTexts(saved);
  const preferred = (await headers()).get('accept-language') ?? '';
  return createTexts(/^(no|nb|nn)\b/i.test(preferred) ? 'no' : 'en');
}
