// apps/admin/src/app/not-found.js
import Link from 'next/link';
import { getTexts } from '@/lib/language';

export default async function NotFound() {
  const { t } = await getTexts();
  return (
    <main className="narrow">
      <p className="message">{t('ERROR_NOT_FOUND')}</p>
      <Link href="/">{t('NAV_DOCTORS')}</Link>
    </main>
  );
}
