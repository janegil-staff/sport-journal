// apps/admin/src/app/activate/ActivateForm.js
'use client';

import Link from 'next/link';
import { useState } from 'react';
import { activate, startActivation } from '@/actions/auth';
import { ActionForm } from '@/components/ActionForm';
import { Field } from '@/components/Field';
import { useTexts } from '@/components/TextsProvider';

export function ActivateForm() {
  const { t } = useTexts();
  const [setup, setSetup] = useState(null);
  const [done, setDone] = useState(false);
  const [missing, setMissing] = useState(false);

  // Starts on a click, so email scanners that open links don't use the invitation
  async function start() {
    const inviteToken = window.location.hash.slice(1);
    setMissing(!inviteToken);
    if (!inviteToken) return null;
    const result = await startActivation(inviteToken);
    if (!result.error) {
      window.history.replaceState(null, '', '/activate');
      setSetup({ ...result, inviteToken });
    }
    return result;
  }

  async function finish(previous, form) {
    const result = await activate(previous, form);
    if (result.ok) setDone(true);
    return result;
  }

  if (done) {
    return (
      <section className="card">
        <p role="status" className="message">{t('ACTIVATE_DONE')}</p>
        <Link href="/sign-in">{t('AUTH_SIGN_IN')}</Link>
      </section>
    );
  }

  if (!setup) {
    return (
      <section className="card">
        <ActionForm key="start" action={start} submit={t('ACTIVATE_START')}>
          <p>{t('ACTIVATE_INTRO')}</p>
          {missing ? <p role="alert" className="message danger">{t('ACTIVATE_MISSING')}</p> : null}
        </ActionForm>
      </section>
    );
  }

  return (
    <section className="card">
      <h2>{t('ACTIVATE_WELCOME', { name: setup.name })}</h2>
      <ActionForm key="finish" action={finish} submit={t('ACTIVATE_FINISH')}>
        <input type="hidden" name="inviteToken" value={setup.inviteToken} />
        <input type="text" name="username" value={setup.email} autoComplete="username" readOnly hidden />
        <Field
          label={t('ACTIVATE_PASSWORD')}
          name="password"
          type="password"
          minLength={12}
          maxLength={200}
          autoComplete="new-password"
        />
        <p>{t('ACTIVATE_SCAN')}</p>
        <a className="button secondary phone-only" href={setup.otpauthUrl}>
          {t('ACTIVATE_OPEN_APP')}
        </a>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qr} alt="QR" width={220} height={220} />
        <p className="muted">
          {t('ACTIVATE_KEY')} <code>{setup.secret.match(/.{1,4}/g).join(' ')}</code>
        </p>
        <Field label={t('AUTH_CODE')} name="code" inputMode="numeric" autoComplete="one-time-code" />
      </ActionForm>
    </section>
  );
}
