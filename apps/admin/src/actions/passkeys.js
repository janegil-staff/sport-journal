// apps/admin/src/actions/passkeys.js
'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, attempt } from '@/lib/api';
import { acceptAdmin } from '@/lib/signIn';

export async function startPasskeySignIn() {
  return attempt(() => api('/passkeys/sign-in/start', { method: 'POST' }));
}

export async function finishPasskeySignIn({ challengeId, response }) {
  const result = await attempt(async () =>
    acceptAdmin(await api('/passkeys/sign-in', { method: 'POST', body: { challengeId, response } }))
  );
  if (result.ok) redirect('/');
  return result;
}

export async function startAddingPasskey() {
  return attempt(() => api('/passkeys/start', { method: 'POST' }));
}

export async function addPasskey({ challengeId, response, device }) {
  const result = await attempt(async () => {
    await api('/passkeys', { method: 'POST', body: { challengeId, response, device: String(device) } });
    return { ok: 'PASSKEY_ADDED' };
  });
  revalidatePath('/security');
  return result;
}

export async function removePasskey(id) {
  const result = await attempt(async () => {
    await api(`/passkeys/${encodeURIComponent(String(id))}`, { method: 'DELETE' });
    return { ok: 'PASSKEY_REMOVED' };
  });
  revalidatePath('/security');
  return result;
}
