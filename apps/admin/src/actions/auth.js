// apps/admin/src/actions/auth.js
'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { api, attempt, clearSession, saveSession } from '@/lib/api';
import { isLanguage } from '@/lib/translate';

const field = (form, name) => String(form.get(name) ?? '');

export async function signIn(previous, form) {
  return attempt(async () => {
    const { challengeId } = await api('/auth/login', {
      method: 'POST',
      body: { email: field(form, 'email'), password: field(form, 'password') },
    });
    return { challengeId };
  });
}

export async function confirmCode(previous, form) {
  const result = await attempt(async () => {
    const { token, user } = await api('/auth/verify', {
      method: 'POST',
      body: { challengeId: field(form, 'challengeId'), code: field(form, 'code').replace(/\s/g, '') },
    });
    if (user.role !== 'admin') {
      await api('/auth/logout', { method: 'POST', token });
      return { error: 'ONLY_ADMINS' };
    }
    await saveSession(token);
    return { ok: true };
  });
  if (result.ok) redirect('/');
  return result;
}

export async function signOut(expired) {
  await attempt(() => api('/auth/logout', { method: 'POST' })).catch(() => {});
  await clearSession();
  redirect(expired === true ? '/sign-in?expired=1' : '/sign-in');
}

export async function startActivation(inviteToken, setupCode) {
  return attempt(async () => {
    const { name, email, secret, otpauthUrl } = await api('/auth/activate/start', {
      method: 'POST',
      body: { inviteToken: String(inviteToken), setupCode: String(setupCode) },
    });
    return { name, email, secret, otpauthUrl, qr: await QRCode.toDataURL(otpauthUrl, { width: 220, margin: 2 }) };
  });
}

export async function activate(previous, form) {
  return attempt(async () => {
    await api('/auth/activate', {
      method: 'POST',
      body: {
        inviteToken: field(form, 'inviteToken'),
        setupCode: field(form, 'setupCode'),
        password: field(form, 'password'),
        code: field(form, 'code').replace(/\s/g, ''),
      },
    });
    return { ok: true };
  });
}

export async function setLanguage(form) {
  const code = field(form, 'language');
  if (isLanguage(code)) {
    (await cookies()).set('language', code, { path: '/', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' });
  }
}
