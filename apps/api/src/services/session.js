// apps/api/src/services/session.js
import { config } from '../config.js';
import { createToken, hashToken } from '../lib/crypto.js';
import { Session } from '../models/Session.js';
import { currentAccesses } from './access.js';
import { writeLog } from './audit.js';

export async function presentUser(user) {
  const accesses = user.role === 'doctor' ? await currentAccesses(user._id) : [];
  return {
    id: String(user._id),
    name: user.name,
    role: user.role,
    testServer: config.testServer,
    access: accesses[0] ?? null,
    accesses,
  };
}

export async function startSession(user, details) {
  await writeLog({ action: 'LOGIN', actor: user, details });
  const token = createToken();
  await Session.create({
    user: user._id,
    tokenHash: hashToken(token),
    lastActiveAt: new Date(),
    expiresAt: new Date(Date.now() + config.sessionMaxMs),
  });
  return { token, user: await presentUser(user) };
}

export const isRecent = (session) =>
  Date.now() - (session.expiresAt.getTime() - config.sessionMaxMs) < config.recentSignInMs;
