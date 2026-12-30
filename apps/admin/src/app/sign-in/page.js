// apps/admin/src/app/sign-in/page.js
import { LanguagePicker } from '@/components/LanguagePicker';
import { getTexts } from '@/lib/language';
import { SignInForm } from './SignInForm';

export default async function SignInPage({ searchParams }) {
  const { t } = await getTexts();
  const { expired } = await searchParams;
  return (
    <main className="narrow">
      <header>
        <h1 className="brand">SportJournal</h1>
        <p className="muted">{t('AUTH_TAGLINE')}</p>
      </header>
      {expired ? <p className="message">{t('AUTH_EXPIRED')}</p> : null}
      <SignInForm />
      <p className="muted">{t('AUTH_LOST')}</p>
      <LanguagePicker />
    </main>
  );
}
