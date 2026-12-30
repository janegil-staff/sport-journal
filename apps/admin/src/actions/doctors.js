// apps/admin/src/actions/doctors.js
// The API checks the session, the role and the federation on every call.
'use server';

import { revalidatePath } from 'next/cache';
import { api, attempt } from '@/lib/api';

const field = (form, name) => String(form.get(name) ?? '');
const segment = (value) => encodeURIComponent(String(value));

async function change(action) {
  const result = await attempt(action);
  revalidatePath('/', 'layout');
  return result;
}

export async function addDoctor(previous, form) {
  return change(async () => {
    const { inviteSent, setupCode } = await api('/admin/users', {
      method: 'POST',
      body: {
        name: field(form, 'name'),
        email: field(form, 'email'),
        hprNumber: field(form, 'hprNumber').replace(/\s/g, ''),
      },
    });
    if (inviteSent === null) return { ok: 'DOCTOR_CREATED_EXISTING' };
    return inviteSent ? { ok: 'DOCTOR_CREATED', setupCode } : { warning: 'DOCTOR_CREATED_NO_MAIL' };
  });
}

export async function resendInvite(id) {
  return change(async () => {
    const { inviteSent, setupCode } = await api(`/admin/users/${segment(id)}/invite`, { method: 'POST' });
    return inviteSent ? { ok: 'DOCTOR_INVITE_SENT', setupCode } : { warning: 'DOCTOR_INVITE_FAILED' };
  });
}

export async function resetDoctor(id) {
  return change(async () => {
    const { inviteSent, setupCode } = await api(`/admin/users/${segment(id)}/reset`, { method: 'POST' });
    return inviteSent ? { ok: 'RESET_DONE', setupCode } : { warning: 'RESET_NO_MAIL' };
  });
}

export async function verifyHpr(id, previous, form) {
  return change(async () => {
    if (form.get('checked') !== 'yes') return { error: 'INVALID_INPUT' };
    await api(`/admin/users/${segment(id)}/verify-hpr`, { method: 'POST' });
    return {};
  });
}

export async function blockDoctor(id) {
  return change(async () => {
    await api(`/admin/users/${segment(id)}/block`, { method: 'POST' });
    return { ok: 'ACCESS_BLOCKED' };
  });
}

export async function grantAccess(userId, previous, form) {
  return change(async () => {
    await api('/admin/access', {
      method: 'POST',
      body: {
        userId,
        team: field(form, 'team'),
        event: field(form, 'event'),
        from: field(form, 'from'),
        to: field(form, 'to'),
        rights: form.getAll('rights').map(String),
      },
    });
    return { ok: 'ACCESS_GRANTED' };
  });
}

export async function changeLastDay(id, previous, form) {
  return change(async () => {
    await api(`/admin/access/${segment(id)}`, { method: 'PATCH', body: { to: field(form, 'to') } });
    return { ok: 'ACCESS_CHANGED' };
  });
}

export async function reviewAccess(ids, previous, form) {
  return change(async () => {
    if (form.get('checked') !== 'yes') return { error: 'INVALID_INPUT' };
    await api('/admin/access/review', { method: 'POST', body: { accesses: ids } });
    return { ok: 'REVIEW_DONE' };
  });
}

export async function revokeAccess(id) {
  return change(async () => {
    await api(`/admin/access/${segment(id)}/revoke`, { method: 'POST' });
    return {};
  });
}
