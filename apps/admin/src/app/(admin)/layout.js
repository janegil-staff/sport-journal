// apps/admin/src/app/(admin)/layout.js
import { signOut } from '@/actions/auth';
import { IdleSignOut } from '@/components/IdleSignOut';
import { LanguagePicker } from '@/components/LanguagePicker';
import { NavLink } from '@/components/NavLink';
import { api } from '@/lib/api';
import { getTexts } from '@/lib/language';

export default async function AdminLayout({ children }) {
  const { t } = await getTexts();
  const { user } = await api('/auth/me');
  return (
    <>
      <IdleSignOut />
      <header className="topbar">
        <strong className="brand">SportJournal</strong>
        <nav>
          <NavLink href="/" also="/doctors">{t('NAV_DOCTORS')}</NavLink>
          <NavLink href="/access">{t('NAV_ACCESS')}</NavLink>
          <NavLink href="/log">{t('NAV_LOG')}</NavLink>
          <NavLink href="/security">{t('NAV_SECURITY')}</NavLink>
        </nav>
        <div className="account">
          <LanguagePicker />
          <span>{user.name}</span>
          <form action={signOut}>
            <button className="secondary">{t('AUTH_SIGN_OUT')}</button>
          </form>
        </div>
      </header>
      <main className="wide">
        {user.testServer ? <p className="message danger">{t('TEST_SERVER')}</p> : null}
        {children}
      </main>
    </>
  );
}
