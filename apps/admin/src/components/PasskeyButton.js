// apps/admin/src/components/PasskeyButton.js
'use client';

import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useState, useSyncExternalStore } from 'react';
import { addPasskey, finishPasskeySignIn, startAddingPasskey, startPasskeySignIn } from '@/actions/passkeys';
import { answerWithPasskey, createPasskey, deviceName } from '@/lib/passkey';
import { Message } from './ActionForm';
import { useTexts } from './TextsProvider';

const never = () => () => {};

function PasskeyButton({ title, variant, action }) {
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  // Only known in the browser, so the button appears once the page is loaded
  const supported = useSyncExternalStore(never, browserSupportsWebAuthn, () => false);
  if (!supported) return null;

  async function press() {
    setPending(true);
    setResult(null);
    try {
      const next = await action();
      // Closing the window is not a mistake
      setResult(next?.error === 'PASSKEY_CANCELLED' ? null : next);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="form">
      <button type="button" className={variant} onClick={press} disabled={pending} aria-busy={pending}>
        {title}
      </button>
      <Message result={result} />
    </div>
  );
}

export function SignInWithPasskey() {
  const { t } = useTexts();
  async function signIn() {
    const start = await startPasskeySignIn();
    if (start.error) return start;
    const { response, error } = await answerWithPasskey(start.options);
    if (error) return { error };
    return finishPasskeySignIn({ challengeId: start.challengeId, response });
  }
  return <PasskeyButton title={t('PASSKEY_SIGN_IN')} variant="primary" action={signIn} />;
}

export function AddPasskey() {
  const { t } = useTexts();
  async function add() {
    const start = await startAddingPasskey();
    if (start.error) return start;
    const { response, error } = await createPasskey(start.options);
    if (error) return { error };
    return addPasskey({ challengeId: start.challengeId, response, device: deviceName() });
  }
  return <PasskeyButton title={t('PASSKEY_ADD')} variant="primary" action={add} />;
}
