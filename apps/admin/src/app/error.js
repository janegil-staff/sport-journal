// apps/admin/src/app/error.js
'use client';

import { useTexts } from '@/components/TextsProvider';

export default function ErrorPage() {
  const { t } = useTexts();
  return (
    <main className="narrow">
      <p role="alert" className="message danger">{t('ERROR_UNKNOWN')}</p>
    </main>
  );
}
