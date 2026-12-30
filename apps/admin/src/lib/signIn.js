// apps/admin/src/lib/signIn.js
import 'server-only';
import { api, saveSession } from './api';

// Doctors use the app. Their sign-in is ended again at once.
export async function acceptAdmin({ token, user }) {
  if (user.role !== 'admin') {
    await api('/auth/logout', { method: 'POST', token });
    return { error: 'ONLY_ADMINS' };
  }
  await saveSession(token);
  return { ok: true };
}
