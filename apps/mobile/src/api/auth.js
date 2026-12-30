// src/api/auth.js
import { DEMO } from '../config';
import { demoLogin, demoVerify } from './demo';
import { request } from './client';

// Step 1 of sign-in. Returns { challengeId }
export function login(email, password) {
  if (DEMO) return demoLogin(email, password);
  return request('/auth/login', { method: 'POST', body: { email, password } });
}

// Step 2 of sign-in. Returns { token, user }
export function verifyCode(challengeId, code) {
  if (DEMO) return demoVerify(challengeId, code);
  return request('/auth/verify', { method: 'POST', body: { challengeId, code } });
}

export function logout(token) {
  if (DEMO) return Promise.resolve();
  return request('/auth/logout', { method: 'POST', token });
}
