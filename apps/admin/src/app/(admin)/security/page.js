// apps/admin/src/app/(admin)/security/page.js
import { removePasskey } from '@/actions/passkeys';
import { ActionForm } from '@/components/ActionForm';
import { AddPasskey } from '@/components/PasskeyButton';
import { api } from '@/lib/api';
import { getTexts } from '@/lib/language';

export default async function SecurityPage() {
  const { t, time } = await getTexts();
  const { passkeys } = await api('/passkeys');
  return (
    <>
      <h1>{t('NAV_SECURITY')}</h1>
      <section className="card">
        <h2>{t('PASSKEY_TITLE')}</h2>
        <p>{t('PASSKEY_HELP')}</p>
        <AddPasskey />
      </section>
      {passkeys.length ? null : <p className="message">{t('PASSKEY_NONE')}</p>}
      {passkeys.map((passkey) => (
        <section key={passkey.id} className="card">
          <h3>{passkey.device}</h3>
          <p className="muted">
            {t('PASSKEY_CREATED', { date: time(passkey.createdAt) })}
            <br />
            {passkey.lastUsedAt ? t('PASSKEY_USED', { date: time(passkey.lastUsedAt) }) : t('PASSKEY_UNUSED')}
          </p>
          <ActionForm
            action={removePasskey.bind(null, passkey.id)}
            submit={t('PASSKEY_REMOVE')}
            variant="danger"
            confirm={t('PASSKEY_REMOVE_CONFIRM', { device: passkey.device })}
          />
        </section>
      ))}
    </>
  );
}
