// apps/admin/src/components/ActionForm.js
'use client';

import { startTransition, useActionState, useEffect, useRef } from 'react';
import { useTexts } from './TextsProvider';

export function Message({ result }) {
  const { t } = useTexts();
  if (result?.error) return <p role="alert" className="message danger">{errorText(t, result.error)}</p>;
  if (result?.warning) return <p role="alert" className="message danger">{t(result.warning)}</p>;
  if (typeof result?.ok === 'string') {
    return (
      <div role="status" className="message">
        <p>{t(result.ok)}</p>
        {result.setupCode ? (
          <>
            <p>{t('SETUP_CODE')} <strong>{result.setupCode.replace(/(\d{4})(\d{4})/, '$1 $2')}</strong></p>
            <p>{t('SETUP_CODE_HELP')}</p>
          </>
        ) : null}
      </div>
    );
  }
  return null;
}

function errorText(t, code) {
  const key = `ERROR_${code}`;
  const text = t(key);
  return text === key ? t('ERROR_UNKNOWN') : text;
}

// Keeps what the person typed when something is wrong, and empties the form when it worked.
// method="post" keeps passwords out of the address bar if the page isn't fully loaded yet.
export function ActionForm({ action, submit, variant = 'primary', confirm, className = 'form', children }) {
  const [result, run, pending] = useActionState(action, null);
  const form = useRef(null);

  useEffect(() => {
    if (result && !result.error) form.current?.reset();
  }, [result]);

  function handleSubmit(event) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => run(data));
  }

  return (
    <form ref={form} method="post" onSubmit={handleSubmit} className={className}>
      {children}
      <Message result={result} />
      <button type="submit" className={variant} disabled={pending} aria-busy={pending}>
        {submit}
      </button>
    </form>
  );
}
