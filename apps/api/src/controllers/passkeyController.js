// apps/api/src/controllers/passkeyController.js
import { z } from 'zod';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Passkey } from '../models/Passkey.js';
import { writeLog } from '../services/audit.js';
import { sendPasskeyAdded } from '../services/mail.js';
import {
  checkSignIn,
  presentPasskey,
  readRegistration,
  registrationOptions,
  signInOptions,
} from '../services/passkeys.js';
import { isRecent, startSession } from '../services/session.js';

const encoded = z.string().min(1).max(20_000);
// The rest of the answer is checked by the library that reads it
const answer = (fields) =>
  z.looseObject({
    id: z.string().min(1).max(2000),
    rawId: z.string().min(1).max(2000),
    type: z.literal('public-key'),
    response: z.looseObject({ clientDataJSON: encoded, ...fields }),
    clientExtensionResults: z.looseObject({}).default({}),
  });

// GET /passkeys/apps  Which apps may use passkeys for the web address. Shown to Apple and Google.
export function apps(req, res) {
  const { appleApps, androidPackage, androidCertificates } = config.passkeys;
  res.json({ appleApps, androidPackage, androidCertificates });
}

// POST /passkeys/sign-in/start
export async function startSignIn(req, res) {
  res.json(await signInOptions());
}

// POST /passkeys/sign-in
export async function signIn(req, res) {
  const body = v.parse(
    z.object({ challengeId: v.token, response: answer({ authenticatorData: encoded, signature: encoded }) }),
    req.body
  );
  const { user, accepted } = await checkSignIn(body);
  if (!accepted) {
    await writeLog({ action: 'LOGIN_FAILED', actor: user, details: { step: 'passkey' } });
    throw new HttpError(401, 'PASSKEY_UNKNOWN');
  }
  res.json(await startSession(user, { method: 'passkey' }));
}

// GET /passkeys
export async function list(req, res) {
  const passkeys = await Passkey.find({ user: req.user._id }).sort({ createdAt: 1 });
  res.json({ passkeys: passkeys.map(presentPasskey) });
}

// So nobody can add their own passkey on a phone or computer that was left signed in
function mustBeRecent(req) {
  if (!isRecent(req.session)) throw new HttpError(403, 'SIGN_IN_AGAIN');
}

// POST /passkeys/start
export async function startAdding(req, res) {
  mustBeRecent(req);
  res.json(await registrationOptions(req.user));
}

const log = (req, action, passkey) =>
  Promise.all(
    req.user.federations.map((federation) =>
      writeLog({ action, actor: req.user, federation, details: { passkey: passkey._id, device: passkey.device } })
    )
  );

// POST /passkeys
export async function add(req, res) {
  mustBeRecent(req);
  const body = v.parse(
    z.object({ challengeId: v.token, device: v.text, response: answer({ attestationObject: encoded }) }),
    req.body
  );
  const passkey = await readRegistration({ ...body, user: req.user });
  await log(req, 'PASSKEY_ADDED', passkey);
  try {
    await passkey.save();
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'PASSKEY_EXISTS');
    throw error;
  }
  await sendPasskeyAdded(req.user, passkey.device);
  res.status(201).json({ passkey: presentPasskey(passkey) });
}

// DELETE /passkeys/:id
export async function remove(req, res) {
  const passkey = await Passkey.findOne({ _id: v.parse(v.id, req.params.id), user: req.user._id });
  if (!passkey) throw new HttpError(404, 'NOT_FOUND');
  await log(req, 'PASSKEY_REMOVED', passkey);
  await passkey.deleteOne();
  res.status(204).end();
}
