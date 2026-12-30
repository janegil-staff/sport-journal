// apps/api/test/reset.test.js
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApi } from './helpers.js';

let api;
let models;
let lib;
const outbox = [];
const people = {};
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });

before(async () => {
  api = await startApi('reset');
  models = Object.assign(
    {},
    ...(await Promise.all(['Access', 'AuditLog', 'Federation', 'User'].map((name) => import(`../src/models/${name}.js`))))
  );
  lib = {
    ...(await import('../src/lib/crypto.js')),
    ...(await import('../src/lib/dates.js')),
    ...(await import('../src/lib/totp.js')),
  };
  const { mailer } = await import('../src/services/mail.js');
  mailer.send = async (message) => outbox.push(message);

  const volley = await models.Federation.create({ name: 'Volley' });
  const handball = await models.Federation.create({ name: 'Handball' });
  const secret = lib.createSecret();
  for (const [name, role, federations] of [
    ['doctor', 'doctor', [volley, handball]],
    ['admin', 'admin', [volley]],
    ['stranger', 'admin', [await models.Federation.create({ name: 'Basket' })]],
  ]) {
    const user = await models.User.create({
      name,
      email: `${name}@test.no`,
      role,
      federations: federations.map(({ _id }) => _id),
      active: true,
      passwordHash: await lib.hashPassword('the-old-password'),
      totpSecret: lib.encrypt(secret),
    });
    people[name] = { user, secret, token: await api.tokenFor(user) };
  }
  await models.Access.create({
    user: people.doctor.user._id,
    federation: volley._id,
    team: 'U20',
    event: 'EM',
    from: lib.todayInOslo(),
    to: lib.todayInOslo(),
    rights: ['READ'],
    grantedBy: people.admin.user._id,
  });
});

after(() => api?.stop());

test('a reset ends the old sign-in and gives a new one', async () => {
  const { id } = people.doctor.user;
  assert.equal((await as('stranger', 'POST', `/admin/users/${id}/reset`)).status, 404);
  assert.equal((await as('doctor', 'POST', `/admin/users/${id}/reset`)).status, 403);
  assert.equal((await as('doctor', 'GET', '/auth/me')).status, 200);

  const reset = await as('admin', 'POST', `/admin/users/${id}/reset`);
  assert.equal(reset.body.inviteSent, true);
  const { setupCode } = reset.body;
  assert.equal(outbox[0].to, 'doctor@test.no');
  assert.match(outbox[0].subject, /New sign-in/);

  // Nothing old works
  assert.equal((await as('doctor', 'GET', '/auth/me')).status, 401);
  const login = (password) => api.call('POST', '/auth/login', { body: { email: 'doctor@test.no', password } });
  assert.equal((await login('the-old-password')).body.code, 'INVALID_LOGIN');
  assert.equal((await as('admin', 'POST', `/admin/users/${id}/reset`)).body.code, 'NOT_ACTIVE');

  // The link gives a new authenticator key and password
  const inviteToken = outbox[0].text.match(/activate#([\w-]+)/)[1];
  const { secret } = (await api.call('POST', '/auth/activate/start', { body: { inviteToken, setupCode } })).body;
  assert.notEqual(secret, people.doctor.secret);
  const code = lib.codeForStep(secret, lib.currentStep());
  const body = { inviteToken, setupCode, password: 'a-brand-new-password', code };
  assert.equal((await api.call('POST', '/auth/activate', { body })).status, 204);
  assert.equal((await api.call('POST', '/auth/activate', { body })).status, 401);

  const { challengeId } = (await login('a-brand-new-password')).body;
  const next = lib.codeForStep(secret, lib.currentStep() + 1);
  const signedIn = await api.call('POST', '/auth/verify', { body: { challengeId, code: next } });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.body.user.access.team, 'U20', 'the access is kept');

  assert.equal(await models.AuditLog.countDocuments({ action: 'SIGN_IN_RESET' }), 2, 'logged in both federations');
});

test('the app is signed in straight after the setup', async () => {
  const { setupCode } = (await as('admin', 'POST', `/admin/users/${people.doctor.user.id}/reset`)).body;
  const inviteToken = outbox.at(-1).text.match(/activate#([\w-]+)/)[1];
  const { secret } = (await api.call('POST', '/auth/activate/start', { body: { inviteToken, setupCode } })).body;
  const body = { inviteToken, setupCode, password: 'kaffe-og-ski', signIn: true };

  const wrong = await api.call('POST', '/auth/activate', { body: { ...body, code: lib.codeForStep(secret, 1) } });
  assert.equal(wrong.body.code, 'INVALID_CODE');
  assert.equal(wrong.body.token, undefined);

  const code = lib.codeForStep(secret, lib.currentStep());
  const { status, body: signedIn } = await api.call('POST', '/auth/activate', { body: { ...body, code } });
  assert.equal(status, 200);
  assert.equal(signedIn.user.access.team, 'U20');
  assert.equal((await api.call('GET', '/auth/me', { token: signedIn.token })).status, 200);
});

test('the emailed link is not enough without the setup code', async () => {
  const { id } = people.doctor.user;
  const { setupCode } = (await as('admin', 'POST', `/admin/users/${id}/reset`)).body;
  const inviteToken = outbox.at(-1).text.match(/activate#([\w-]+)/)[1];
  assert.ok(!outbox.at(-1).text.includes(setupCode));
  const start = (code) => api.call('POST', '/auth/activate/start', { body: { inviteToken, setupCode: code } });
  const wrong = String((Number(setupCode) + 1) % 100_000_000).padStart(8, '0');

  assert.equal((await api.call('POST', '/auth/activate/start', { body: { inviteToken } })).status, 400);
  const { secret } = (await start(setupCode)).body;
  // The last step needs it too, also with a correct one-time code
  const code = lib.codeForStep(secret, lib.currentStep());
  const finish = await api.call('POST', '/auth/activate', {
    body: { inviteToken, setupCode: wrong, password: 'kaffe-og-ski', code },
  });
  assert.equal(finish.body.code, 'INVALID_SETUP_CODE');

  // Right codes don't use up attempts, and guesses at the same moment all count
  for (let i = 0; i < 6; i += 1) assert.equal((await start(setupCode)).status, 200);
  const guesses = await Promise.all(Array.from({ length: 10 }, () => start(wrong)));
  assert.equal(guesses.filter(({ body }) => body.code === 'INVALID_SETUP_CODE').length, 4);
  assert.equal((await start(setupCode)).body.code, 'INVALID_INVITE', 'locked, also with the right code');
  assert.equal(await models.AuditLog.countDocuments({ action: 'ACTIVATION_FAILED' }), 10, 'five in both federations');

  // A new invitation works again, and only with its own code
  const again = (await as('admin', 'POST', `/admin/users/${id}/invite`)).body;
  const newToken = outbox.at(-1).text.match(/activate#([\w-]+)/)[1];
  const { status } = await api.call('POST', '/auth/activate/start', {
    body: { inviteToken: newToken, setupCode: again.setupCode },
  });
  assert.equal(status, 200);
});

test('invitations from before setup codes no longer work', async () => {
  const { id } = people.doctor.user;
  const { setupCode } = (await as('admin', 'POST', `/admin/users/${id}/invite`)).body;
  const inviteToken = outbox.at(-1).text.match(/activate#([\w-]+)/)[1];
  await models.User.updateOne({ _id: id }, { $unset: { setupCodeHash: 1 } });
  const { body } = await api.call('POST', '/auth/activate/start', { body: { inviteToken, setupCode } });
  assert.equal(body.code, 'INVALID_INVITE');
});
