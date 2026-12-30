// apps/admin/src/app/activate/page.js
import { LanguagePicker } from '@/components/LanguagePicker';
import { getTexts } from '@/lib/language';
import { ActivateForm } from './ActivateForm';

export default async function ActivatePage() {
  const { t } = await getTexts();
  return (
    <main className="narrow">
      <header>
        <h1 className="brand">SportJournal</h1>
        <p className="muted">{t('ACTIVATE_TITLE')}</p>
      </header>
      <ActivateForm />
      <LanguagePicker />
    </main>
  );
}
