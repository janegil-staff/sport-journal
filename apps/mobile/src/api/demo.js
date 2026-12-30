// src/api/demo.js
// Fictional users for development. Never put real people here.
import { ApiError } from './client';

export const DEMO_PASSWORD = 'demo1234';
export const DEMO_CODE = '123456';

const users = {
  'lege@demo.no': {
    id: 'u1',
    name: 'Kari Eksempel',
    role: 'doctor',
    access: {
      federation: 'Norges Volleyballforbund',
      team: 'U20-landslaget',
      event: 'EM-kvalifisering 2027',
      from: '2026-12-28',
      to: '2027-01-18',
    },
  },
  'admin@demo.no': {
    id: 'u2',
    name: 'Per Eksempel',
    role: 'admin',
    access: null,
  },
};

const wait = () => new Promise((resolve) => setTimeout(resolve, 400));

export async function demoLogin(email, password) {
  await wait();
  const key = email.trim().toLowerCase();
  if (!users[key] || password !== DEMO_PASSWORD) throw new ApiError('INVALID_LOGIN');
  return { challengeId: key };
}

export async function demoVerify(challengeId, code) {
  await wait();
  if (code !== DEMO_CODE) throw new ApiError('INVALID_CODE');
  return { token: `demo-${challengeId}`, user: users[challengeId] };
}
