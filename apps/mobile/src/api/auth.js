// apps/mobile/src/api/auth.js
import { request } from './client';

// Step 1 of sign-in. Returns { challengeId }
export const login = (email, password) => request('/auth/login', { method: 'POST', body: { email, password } });

// Step 2 of sign-in. Returns { token, user }
export const verifyCode = (challengeId, code) =>
  request('/auth/verify', { method: 'POST', body: { challengeId, code } });

export const logout = (token) => request('/auth/logout', { method: 'POST', token });
