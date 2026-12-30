// apps/mobile/src/api/auth.js
import { request } from './client';

// Step 1 of sign-in. Returns { challengeId }
export const login = (email, password) => request('/auth/login', { method: 'POST', body: { email, password } });

// Step 2 of sign-in. Returns { token, user }
export const verifyCode = (challengeId, code) =>
  request('/auth/verify', { method: 'POST', body: { challengeId, code } });

// The invitation. Returns { name, email, secret, otpauthUrl }
export const startActivation = (inviteToken, setupCode) =>
  request('/auth/activate/start', { method: 'POST', body: { inviteToken, setupCode } });

// Finishes the setup and signs in. Returns { token, user }
export const activate = (inviteToken, setupCode, password, code) =>
  request('/auth/activate', { method: 'POST', body: { inviteToken, setupCode, password, code, signIn: true } });

export const logout = (token) => request('/auth/logout', { method: 'POST', token });
