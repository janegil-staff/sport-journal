// apps/admin/src/app/sign-in/SignInForm.js
'use client';

import { useState } from 'react';
import { confirmCode, signIn } from '@/actions/auth';
import { ActionForm } from '@/components/ActionForm';
import { Field } from '@/components/Field';
import { SignInWithPasskey } from '@/components/PasskeyButton';
import { useTexts } from '@/components/TextsProvider';

export function SignInForm() {
  const { t } = useTexts();
  const [challengeId, setChallengeId] = useState(null);

  async function submitPassword(previous, form) {
    const result = await signIn(previous, form);
    if (result.challengeId) setChallengeId(result.challengeId);
    return result;
  }

  if (!challengeId) {
    return (
      <section className="card">
        <SignInWithPasskey />
        <ActionForm key="password" action={submitPassword} submit={t('AUTH_CONTINUE')} variant="secondary">
          <Field label={t('AUTH_EMAIL')} name="email" type="email" autoComplete="username" />
          <Field label={t('AUTH_PASSWORD')} name="password" type="password" autoComplete="current-password" />
        </ActionForm>
      </section>
    );
  }

  return (
    <section className="card">
      <ActionForm key="code" action={confirmCode} submit={t('AUTH_SIGN_IN')}>
        <p>{t('AUTH_CODE_HELP')}</p>
        <input type="hidden" name="challengeId" value={challengeId} />
        <Field label={t('AUTH_CODE')} name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus />
      </ActionForm>
      <button type="button" className="secondary" onClick={() => setChallengeId(null)}>
        {t('AUTH_BACK')}
      </button>
    </section>
  );
}
