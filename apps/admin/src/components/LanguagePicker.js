// apps/admin/src/components/LanguagePicker.js
import { setLanguage } from '@/actions/auth';
import { getTexts } from '@/lib/language';
import { languages } from '@/lib/translate';

export async function LanguagePicker() {
  const { language, t } = await getTexts();
  return (
    <form action={setLanguage} className="languages" role="group" aria-label={t('LANGUAGE')}>
      {languages.map(({ code, label }) => (
        <button key={code} name="language" value={code} lang={code} aria-pressed={code === language}>
          {label}
        </button>
      ))}
    </form>
  );
}
