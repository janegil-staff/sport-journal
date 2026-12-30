// apps/api/test/passkeys.test.js
import assert from 'node:assert/strict';
import { createHash, createSign, generateKeyPairSync, randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { startApi } from './helpers.js';

const CERT = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':');
const DOMAIN = 'admin.example.no';
const WEB = `https://${DOMAIN}`; // Also what an iPhone sends
const ANDROID = `android:apk-key-hash:${Buffer.from(CERT.replaceAll(':', ''), 'hex').toString('base64url')}`;
process.env.ADMIN_URL = WEB;
process.env.APPLE_TEAM_ID = 'ABCDE12345';
process.env.ANDROID_CERT_SHA256 = CERT;
process.env.AUTH_RATE_LIMIT = '500';

let api;
let models;
let mailer;
let resetSignIn;
const outbox = [];
const people = {};
const sha256 = (data) => createHash('sha256').update(data).digest();
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });

// A phone, reduced to what the API can see of it
function createDevice({ origin = WEB, domain = DOMAIN, verified = true } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = randomBytes(32);
  let counter = 0;
  const flags = (more) => 0x01 | (verified ? 0x04 : 0) | 0x08 | 0x10 | more; // Synced
  const clientData = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin }));
  const authData = (more, rest = Buffer.alloc(0)) => {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    return Buffer.concat([sha256(domain), Buffer.from([flags(more)]), count, rest]);
  };
  const answer = (response) => ({
    id: id.toString('base64url'),
    rawId: id.toString('base64url'),
    type: 'public-key',
    clientExtensionResults: {},
    response,
  });
  return {
    count: (value) => (counter = value),
    create({ challenge }) {
      const key = isoCBOR.encode(
        new Map([[1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(x, 'base64url'))], [-3, new Uint8Array(Buffer.from(y, 'base64url'))]])
      );
      const data = authData(0x40, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, key]));
      const attestation = isoCBOR.encode(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(data)]]));
      return answer({
        clientDataJSON: clientData('webauthn.create', challenge).toString('base64url'),
        attestationObject: Buffer.from(attestation).toString('base64url'),
      });
    },
    get({ challenge }) {
      const client = clientData('webauthn.get', challenge);
      const data = authData(0);
      const signature = createSign('sha256').update(Buffer.concat([data, sha256(client)])).sign(privateKey);
      return answer({
        clientDataJSON: client.toString('base64url'),
        authenticatorData: data.toString('base64url'),
        signature: signature.toString('base64url'),
      });
    },
  };
}

async function add(name, device, label = 'iPhone') {
  const { body, status } = await as(name, 'POST', '/passkeys/start');
  if (status !== 200) return { status, body };
  return as(name, 'POST', '/passkeys', { challengeId: body.challengeId, device: label, response: device.create(body.options) });
}
async function signIn(device) {
  const { challengeId, options } = (await api.call('POST', '/passkeys/sign-in/start')).body;
  return api.call('POST', '/passkeys/sign-in', { body: { challengeId, response: device.get(options) } });
}

before(async () => {
  api = await startApi('passkeys');
  const { default: mongoose } = await import('mongoose');
  models = mongoose.models;
  ({ mailer } = await import('../src/services/mail.js'));
  ({ resetSignIn } = await import('../src/services/invite.js'));
  mailer.send = async (message) => outbox.push(message);
  const federation = await models.Federation.create({ name: 'Volley' });
  for (const [name, role] of [['doctor', 'doctor'], ['other', 'doctor'], ['admin', 'admin']]) {
    const user = await models.User.create({ name, email: `${name}@test.no`, role, federations: [federation._id], active: true });
    people[name] = { user, token: await api.tokenFor(user) };
  }
  // api.tokenFor makes hour-long sessions. A new sign-in lasts twelve.
  await models.Session.updateMany({}, { expiresAt: new Date(Date.now() + 12 * 3600000) });
});

after(() => api?.stop());

test('iPhone, Android and the web can add a passkey and sign in with it', async () => {
  const phones = { iPhone: createDevice(), Android: createDevice({ origin: ANDROID }) };
  for (const [label, device] of Object.entries(phones)) {
    const added = await add('doctor', device, label);
    assert.equal(added.status, 201);
    assert.equal(added.body.passkey.synced, true);
    const { status, body } = await signIn(device);
    assert.equal(status, 200);
    assert.equal(body.user.name, 'doctor');
    assert.equal((await api.call('GET', '/auth/me', { token: body.token })).status, 200);
  }
  const { passkeys } = (await as('doctor', 'GET', '/passkeys')).body;
  assert.deepEqual(passkeys.map(({ device }) => device), ['iPhone', 'Android']);
  assert.ok(passkeys[0].lastUsedAt);
  assert.match(outbox.at(-1).text, /Android/);
  assert.equal(outbox.at(-1).to, 'doctor@test.no');
});

test('the options ask for Face ID, fingerprint or screen lock, and no user name', async () => {
  const { options } = (await as('doctor', 'POST', '/passkeys/start')).body;
  assert.equal(options.rp.id, DOMAIN);
  assert.equal(options.authenticatorSelection.userVerification, 'required');
  assert.equal(options.authenticatorSelection.residentKey, 'required');
  assert.equal(options.excludeCredentials.length, 2, 'the same phone is not added twice');
  const start = (await api.call('POST', '/passkeys/sign-in/start')).body;
  assert.equal(start.options.userVerification, 'required');
  assert.ok(!start.options.allowCredentials?.length, 'reveals nothing about accounts');
});

test('wrong addresses, unlocked-only phones and unknown passkeys are refused', async () => {
  for (const wrong of [
    { origin: 'https://admin.example.no.evil.com' },
    { origin: 'android:apk-key-hash:AAAA' },
    { domain: 'evil.com' },
    { verified: false },
  ]) {
    assert.equal((await add('other', createDevice(wrong))).body.code, 'PASSKEY_REFUSED', JSON.stringify(wrong));
  }
  assert.equal((await signIn(createDevice())).body.code, 'PASSKEY_UNKNOWN');
  assert.equal(await models.Passkey.countDocuments({ user: people.other.user._id }), 0);
});

test('an answer works once, and only for what it was made for', async () => {
  const device = createDevice();
  const start = (await as('other', 'POST', '/passkeys/start')).body;
  const body = { challengeId: start.challengeId, device: 'iPhone', response: device.create(start.options) };
  assert.equal((await as('doctor', 'POST', '/passkeys', body)).body.code, 'CHALLENGE_EXPIRED', 'not for another person');
  assert.equal((await as('other', 'POST', '/passkeys', body)).status, 201);
  assert.equal((await as('other', 'POST', '/passkeys', body)).body.code, 'CHALLENGE_EXPIRED');

  const { challengeId, options } = (await api.call('POST', '/passkeys/sign-in/start')).body;
  const response = device.get(options);
  assert.equal((await api.call('POST', '/passkeys/sign-in', { body: { challengeId, response } })).status, 200);
  assert.equal((await api.call('POST', '/passkeys/sign-in', { body: { challengeId, response } })).status, 401);
  const next = (await api.call('POST', '/passkeys/sign-in/start')).body;
  const replayed = await api.call('POST', '/passkeys/sign-in', { body: { challengeId: next.challengeId, response } });
  assert.equal(replayed.body.code, 'PASSKEY_UNKNOWN', 'an old answer to a new question');
});

test('a copied security key is found by its counter', async () => {
  const device = createDevice();
  await add('admin', device, 'Security key');
  device.count(5);
  assert.equal((await signIn(device)).status, 200);
  device.count(3);
  assert.equal((await signIn(device)).status, 401);
});

test('adding a passkey needs a recent sign-in', async () => {
  const token = await api.tokenFor(people.other.user);
  const old = await api.call('POST', '/passkeys/start', { token });
  assert.equal(old.body.code, 'SIGN_IN_AGAIN');
  assert.equal((await api.call('POST', '/passkeys/start')).status, 401);
});

test('a removed passkey stops working, and nobody can remove another person\'s', async () => {
  const device = createDevice();
  const { passkey } = (await add('other', device)).body;
  assert.equal((await as('doctor', 'DELETE', `/passkeys/${passkey.id}`)).status, 404);
  assert.equal((await as('other', 'DELETE', `/passkeys/${passkey.id}`)).status, 204);
  assert.equal((await signIn(device)).body.code, 'PASSKEY_UNKNOWN');
  assert.equal(await models.AuditLog.countDocuments({ action: 'PASSKEY_REMOVED' }), 1);
});

test('a locked password does not lock the passkey, but a reset removes it', async () => {
  const device = createDevice();
  await add('other', device);
  const { _id } = people.other.user;
  await models.User.updateOne({ _id }, { lockedUntil: new Date(Date.now() + 60000) });
  assert.equal((await signIn(device)).status, 200);
  await resetSignIn(await models.User.findById(_id));
  assert.equal((await signIn(device)).status, 401);
  assert.equal(await models.Passkey.countDocuments({ user: _id }), 0);
});

test('Apple and Google can see which apps belong to the address', async () => {
  const { body } = await api.call('GET', '/passkeys/apps');
  assert.deepEqual(body, {
    appleApps: ['ABCDE12345.no.codelab.sportjournal'],
    androidPackage: 'no.codelab.sportjournal',
    androidCertificates: [CERT],
  });
});
