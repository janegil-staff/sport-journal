// apps/api/src/services/passkeys.js
// A passkey is two factors in one: the person's own device, and Face ID, fingerprint or
// screen lock. The API refuses a passkey that was used without the second part.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { config } from '../config.js';
import { createToken, hashToken } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { Passkey } from '../models/Passkey.js';
import { PasskeyChallenge } from '../models/PasskeyChallenge.js';

const { domain, origins } = config.passkeys;
const expected = { expectedOrigin: origins, expectedRPID: domain, requireUserVerification: true };

async function saveChallenge(challenge, user) {
  const challengeId = createToken();
  await PasskeyChallenge.create({
    tokenHash: hashToken(challengeId),
    challenge,
    user,
    expiresAt: new Date(Date.now() + config.challengeMs),
  });
  return challengeId;
}

// Deleted when it is read, so an answer can never be used twice
async function takeChallenge(challengeId, user) {
  const found = await PasskeyChallenge.findOneAndDelete({
    tokenHash: hashToken(challengeId),
    user: user ?? { $exists: false },
    expiresAt: { $gt: new Date() },
  });
  if (!found) throw new HttpError(401, 'CHALLENGE_EXPIRED');
  return found.challenge;
}

export async function registrationOptions(user) {
  const existing = await Passkey.find({ user: user._id });
  if (existing.length >= config.maxPasskeys) throw new HttpError(409, 'TOO_MANY_PASSKEYS');
  const options = await generateRegistrationOptions({
    rpName: 'SportJournal',
    rpID: domain,
    userID: new Uint8Array(user._id.id),
    userName: user.email,
    userDisplayName: user.name,
    timeout: config.challengeMs,
    attestationType: 'none',
    excludeCredentials: existing.map(({ credentialId, transports }) => ({ id: credentialId, transports })),
    // Kept on the device, so nobody has to type an email address to sign in
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  return { challengeId: await saveChallenge(options.challenge, user._id), options };
}

// Checks the answer and returns the passkey, not saved yet
export async function readRegistration({ user, challengeId, response, device }) {
  const expectedChallenge = await takeChallenge(challengeId, user._id);
  const { verified, registrationInfo } = await verifyRegistrationResponse({
    ...expected,
    response,
    expectedChallenge,
  }).catch(() => ({ verified: false }));
  if (!verified) throw new HttpError(400, 'PASSKEY_REFUSED');
  const { credential, credentialDeviceType } = registrationInfo;
  return new Passkey({
    user: user._id,
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports,
    synced: credentialDeviceType === 'multiDevice',
    device,
  });
}

export async function signInOptions() {
  const options = await generateAuthenticationOptions({
    rpID: domain,
    timeout: config.challengeMs,
    userVerification: 'required',
  });
  return { challengeId: await saveChallenge(options.challenge), options };
}

// Returns the user and whether the passkey was accepted. user can be known even when it wasn't.
export async function checkSignIn({ challengeId, response }) {
  const expectedChallenge = await takeChallenge(challengeId);
  const passkey = await Passkey.findOne({ credentialId: response.id }).populate('user');
  if (!passkey?.user) return { accepted: false };
  const { user } = passkey;
  const { verified, authenticationInfo } = await verifyAuthenticationResponse({
    ...expected,
    response,
    expectedChallenge,
    credential: {
      id: passkey.credentialId,
      publicKey: new Uint8Array(passkey.publicKey),
      counter: passkey.counter,
      transports: passkey.transports,
    },
  }).catch(() => ({ verified: false }));
  if (!verified || !user.active) return { user, accepted: false };

  // Still there, and not used by somebody else at the same moment
  const { modifiedCount } = await Passkey.updateOne(
    { _id: passkey._id, counter: passkey.counter },
    { counter: authenticationInfo.newCounter, lastUsedAt: new Date() }
  );
  return { user, accepted: modifiedCount === 1 };
}

export const presentPasskey = (passkey) => ({
  id: String(passkey._id),
  device: passkey.device,
  synced: passkey.synced,
  createdAt: passkey.createdAt,
  lastUsedAt: passkey.lastUsedAt ?? null,
});
