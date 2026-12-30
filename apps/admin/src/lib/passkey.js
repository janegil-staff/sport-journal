// apps/admin/src/lib/passkey.js
// Runs in the browser. Returns the answer, or { error } with a code the forms can show.
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

const cancelled = ['NotAllowedError', 'AbortError'];

async function ask(action) {
  try {
    return { response: await action() };
  } catch (error) {
    if (cancelled.includes(error.name)) return { error: 'PASSKEY_CANCELLED' };
    return { error: error.name === 'InvalidStateError' ? 'PASSKEY_EXISTS' : 'PASSKEY_FAILED' };
  }
}

export const createPasskey = (optionsJSON) => ask(() => startRegistration({ optionsJSON }));
export const answerWithPasskey = (optionsJSON) => ask(() => startAuthentication({ optionsJSON }));

// A name to recognise it by in the list
export function deviceName() {
  const agent = navigator.userAgent;
  const names = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Mac OS X', 'Mac'], ['Windows', 'Windows']];
  return names.find(([text]) => agent.includes(text))?.[1] ?? 'Web';
}
