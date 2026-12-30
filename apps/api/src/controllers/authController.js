// apps/api/src/controllers/authController.js
import { z } from 'zod';
import { config } from '../config.js';
import { createToken, decrypt, encrypt, hashPassword, hashToken, verifyPassword } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { isEasyToGuess, MIN_PASSWORD } from '../lib/passwords.js';
import { createSecret, matchCode, otpauthUrl } from '../lib/totp.js';
import * as v from '../lib/validate.js';
import { Challenge } from '../models/Challenge.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { currentAccesses } from '../services/access.js';
import { writeLog } from '../services/audit.js';

async function presentUser(user) {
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

async function startSession(user) {
  await writeLog({ action: 'LOGIN', actor: user });
  const token = createToken();
  await Session.create({
    user: user._id,
    tokenHash: hashToken(token),
    lastActiveAt: new Date(),
    expiresAt: new Date(Date.now() + config.sessionMaxMs),
  });
  return { token, user: await presentUser(user) };
}

// POST /auth/login
export async function login(req, res) {
  const body = v.parse(z.object({ email: v.email, password: z.string().min(1).max(200) }), req.body);
  const user = await User.findOne({ email: body.email, active: true }).select('+passwordHash +lockedUntil');

  const correct = await verifyPassword(body.password, user?.passwordHash);
  const locked = user?.lockedUntil > new Date();

  if (!correct || locked) {
    if (user && !locked) {
      const updated = await User.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' }).select(
        '+failedLogins'
      );
      if (updated.failedLogins >= config.maxPasswordAttempts) {
        await User.updateOne(
          { _id: user._id },
          { failedLogins: 0, lockedUntil: new Date(Date.now() + config.lockMs) }
        );
      }
    }
    await writeLog({ action: 'LOGIN_FAILED', actor: user, details: { step: 'password', locked: Boolean(locked) } });
    // Same answer in every case, so it doesn't reveal who has an account
    throw new HttpError(401, 'INVALID_LOGIN');
  }

  const challengeId = createToken();
  await Challenge.create({
    user: user._id,
    tokenHash: hashToken(challengeId),
    expiresAt: new Date(Date.now() + config.challengeMs),
  });
  res.json({ challengeId });
}

// POST /auth/verify
export async function verify(req, res) {
  const body = v.parse(z.object({ challengeId: v.token, code: v.code }), req.body);

  const challenge = await Challenge.findOneAndUpdate(
    {
      tokenHash: hashToken(body.challengeId),
      expiresAt: { $gt: new Date() },
      attempts: { $lt: config.maxCodeAttempts },
    },
    { $inc: { attempts: 1 } }
  );
  if (!challenge) throw new HttpError(401, 'CHALLENGE_EXPIRED');

  const user = await User.findOne({ _id: challenge.user, active: true }).select('+totpSecret +lockedUntil');
  if (!user || user.lockedUntil > new Date()) throw new HttpError(401, 'CHALLENGE_EXPIRED');

  const step = matchCode(decrypt(user.totpSecret), body.code);
  // Each code works once: the step must be newer than the last one used
  const accepted =
    step !== null &&
    (await User.updateOne({ _id: user._id, lastTotpStep: { $lt: step } }, { lastTotpStep: step, failedLogins: 0 }))
      .modifiedCount === 1;

  if (!accepted) {
    // Wrong codes count towards the same lock as wrong passwords
    const updated = await User.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' }).select(
      '+failedLogins'
    );
    if (updated.failedLogins >= config.maxPasswordAttempts) {
      await User.updateOne({ _id: user._id }, { failedLogins: 0, lockedUntil: new Date(Date.now() + config.lockMs) });
    }
    await writeLog({ action: 'LOGIN_FAILED', actor: user, details: { step: 'code' } });
    throw new HttpError(401, 'INVALID_CODE');
  }

  await Challenge.deleteOne({ _id: challenge._id });
  res.json(await startSession(user));
}

// GET /auth/me
export async function me(req, res) {
  res.json({ user: await presentUser(req.user) });
}

// POST /auth/logout
export async function logout(req, res) {
  await writeLog({ action: 'LOGOUT', actor: req.user });
  await Session.deleteOne({ _id: req.session._id });
  res.status(204).end();
}

function findInvited(inviteToken) {
  return User.findOne({
    inviteHash: hashToken(inviteToken),
    inviteExpiresAt: { $gt: new Date() },
    active: false,
  }).select('+totpSecret');
}

// POST /auth/activate/start  Gives the new user a secret for the authenticator app
export async function startActivation(req, res) {
  const body = v.parse(z.object({ inviteToken: v.token }), req.body);
  const user = await findInvited(body.inviteToken);
  if (!user) throw new HttpError(401, 'INVALID_INVITE');

  const secret = createSecret();
  user.totpSecret = encrypt(secret);
  await user.save();
  res.json({ name: user.name, email: user.email, secret, otpauthUrl: otpauthUrl(secret, user.email) });
}

// POST /auth/activate  Sets the password and confirms the authenticator app.
// With signIn: true it also signs in, since both have just been checked.
export async function activate(req, res) {
  const body = v.parse(
    z.object({
      inviteToken: v.token,
      password: z.string().min(MIN_PASSWORD).max(200),
      code: v.code,
      signIn: z.boolean().default(false),
    }),
    req.body
  );
  const user = await findInvited(body.inviteToken);
  if (!user?.totpSecret) throw new HttpError(401, 'INVALID_INVITE');
  if (isEasyToGuess(body.password, user)) throw new HttpError(400, 'WEAK_PASSWORD');

  const step = matchCode(decrypt(user.totpSecret), body.code);
  if (step === null) throw new HttpError(401, 'INVALID_CODE');

  await writeLog({ action: 'USER_ACTIVATED', actor: user, federation: user.federations[0] });
  const passwordHash = await hashPassword(body.password);
  const result = await User.updateOne(
    { _id: user._id, active: false, inviteHash: hashToken(body.inviteToken) },
    {
      $set: { passwordHash, active: true, lastTotpStep: step },
      $unset: { inviteHash: 1, inviteExpiresAt: 1 },
    }
  );
  if (result.modifiedCount !== 1) throw new HttpError(401, 'INVALID_INVITE');
  if (body.signIn) return res.json(await startSession(user));
  res.status(204).end();
}
