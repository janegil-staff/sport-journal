// apps/api/test/api.test.js
// Needs a running MongoDB. Uses its own database, which is deleted before and after.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { testDatabase } from './database.js';

process.env.MONGODB_URI = testDatabase('api');
process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
process.env.AUDIT_KEY = randomBytes(32).toString('base64');
process.env.AUTH_RATE_LIMIT = '200';
process.env.INTERNAL_KEY = 'test-internal-key';

const { default: mongoose } = await import('mongoose');
const { app } = await import('../src/app.js');
const { connect, disconnect } = await import('../src/db.js');
const { encrypt, hashPassword } = await import('../src/lib/crypto.js');
const { todayInOslo } = await import('../src/lib/dates.js');
const { base32Encode, codeForStep, createSecret, currentStep } = await import('../src/lib/totp.js');
const { Access } = await import('../src/models/Access.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { Federation } = await import('../src/models/Federation.js');
const { Session } = await import('../src/models/Session.js');
const { User } = await import('../src/models/User.js');
const { accessFlags, accessStatus } = await import('../src/services/access.js');
const { verifyLog, writeLog } = await import('../src/services/audit.js');
const { mailer } = await import('../src/services/mail.js');

const outbox = [];
mailer.send = async (message) => outbox.push(message);
const lastInvite = () => outbox.at(-1).text.match(/activate#([\w-]+)/)[1];

const PASSWORD = 'a-long-test-password';
const day = (offset) => todayInOslo(new Date(Date.now() + offset * 86400000));
let server;
let base;
let volley;
let handball;
let passwordHash;

async function call(method, path, { token, body, headers } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function createUser(email, role, federation) {
  const secret = createSecret();
  const user = await User.create({
    name: email,
    email,
    role,
    federations: [federation._id],
    active: true,
    passwordHash,
    totpSecret: encrypt(secret),
  });
  return { user, secret, email };
}

async function signIn({ user, secret, email }) {
  await User.updateOne({ _id: user._id }, { lastTotpStep: 0 });
  const login = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(login.status, 200);
  const code = codeForStep(secret, currentStep());
  return call('POST', '/auth/verify', { body: { challengeId: login.body.challengeId, code } });
}

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await connect(process.env.MONGODB_URI);
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

  passwordHash = await hashPassword(PASSWORD);
  volley = await Federation.create({ name: 'Volley' });
  handball = await Federation.create({ name: 'Handball' });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await mongoose.connection.dropDatabase();
  await disconnect();
});

test('one-time codes match the RFC 6238 examples', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(codeForStep(secret, Math.floor(59 / 30)), '287082');
  assert.equal(codeForStep(secret, Math.floor(1111111109 / 30)), '081804');
  assert.equal(codeForStep(secret, Math.floor(20000000000 / 30)), '353130');
});

test('access periods follow Norwegian days', () => {
  assert.equal(todayInOslo(new Date('2027-01-18T22:59:00Z')), '2027-01-18');
  assert.equal(todayInOslo(new Date('2027-01-18T23:01:00Z')), '2027-01-19');
  const access = { from: '2027-01-09', to: '2027-01-18' };
  assert.equal(accessStatus(access, '2027-01-08'), 'UPCOMING');
  assert.equal(accessStatus(access, '2027-01-18'), 'ACTIVE');
  assert.equal(accessStatus(access, '2027-01-19'), 'EXPIRED');
});

test('sign-in needs password and code, and each code works once', async () => {
  const doctor = await createUser('login@test.no', 'doctor', volley);
  const wrong = await call('POST', '/auth/login', { body: { email: doctor.email, password: 'wrong' } });
  const unknown = await call('POST', '/auth/login', { body: { email: 'nobody@test.no', password: 'wrong' } });
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);

  const first = await signIn(doctor);
  assert.equal(first.status, 200);
  assert.equal(first.body.user.role, 'doctor');
  assert.equal((await call('GET', '/auth/me', { token: first.body.token })).status, 200);

  const login = await call('POST', '/auth/login', { body: { email: doctor.email, password: PASSWORD } });
  const { lastTotpStep } = await User.findById(doctor.user._id).select('+lastTotpStep');
  const reused = await call('POST', '/auth/verify', {
    body: { challengeId: login.body.challengeId, code: codeForStep(doctor.secret, lastTotpStep) },
  });
  assert.equal(reused.body.code, 'INVALID_CODE');

  assert.equal((await call('POST', '/auth/logout', { token: first.body.token })).status, 204);
  assert.equal((await call('GET', '/auth/me', { token: first.body.token })).status, 401);
});

test('five wrong passwords lock the account', async () => {
  const doctor = await createUser('locked@test.no', 'doctor', volley);
  for (let i = 0; i < 5; i += 1) {
    await call('POST', '/auth/login', { body: { email: doctor.email, password: 'wrong' } });
  }
  const correct = await call('POST', '/auth/login', { body: { email: doctor.email, password: PASSWORD } });
  assert.equal(correct.body.code, 'INVALID_LOGIN');
});

test('wrong codes lock the account even with new sign-in attempts', async () => {
  const doctor = await createUser('codes@test.no', 'doctor', volley);
  const wrongCode = codeForStep(doctor.secret, currentStep() + 1000);
  for (let i = 0; i < 5; i += 1) {
    const login = await call('POST', '/auth/login', { body: { email: doctor.email, password: PASSWORD } });
    await call('POST', '/auth/verify', { body: { challengeId: login.body.challengeId, code: wrongCode } });
  }
  const login = await call('POST', '/auth/login', { body: { email: doctor.email, password: PASSWORD } });
  assert.equal(login.body.code, 'INVALID_LOGIN');
});

test('idle sessions end', async () => {
  const doctor = await createUser('idle@test.no', 'doctor', volley);
  const { body } = await signIn(doctor);
  await Session.updateMany({ user: doctor.user._id }, { lastActiveAt: new Date(Date.now() - 31 * 60000) });
  assert.equal((await call('GET', '/auth/me', { token: body.token })).status, 401);
});

test('input that is not plain text is refused', async () => {
  const result = await call('POST', '/auth/login', { body: { email: { $ne: null }, password: { $ne: null } } });
  assert.equal(result.body.code, 'INVALID_INPUT');
});

test('from invitation to blocked access', async () => {
  const admin = await createUser('admin@test.no', 'admin', volley);
  const { token } = (await signIn(admin)).body;
  const email = 'new@test.no';

  const created = await call('POST', '/admin/users', { token, body: { name: 'New', email, hprNumber: '1234567' } });
  assert.equal(created.status, 201);
  const { user } = created.body;

  // The invitation goes to the doctor only. The admin never sees it.
  assert.equal(created.body.inviteSent, true);
  assert.equal(outbox.at(-1).to, email);
  const firstToken = lastInvite();
  assert.match(created.body.setupCode, /^\d{8}$/);
  assert.ok(!outbox.at(-1).text.includes(created.body.setupCode), 'the code is never emailed');
  assert.ok(!JSON.stringify(created.body).includes(firstToken));

  // A new invitation replaces the old one
  const resent = (await call('POST', `/admin/users/${user.id}/invite`, { token })).body;
  assert.equal(resent.inviteSent, true);
  const { setupCode } = resent;
  const inviteToken = lastInvite();
  assert.equal((await call('POST', '/auth/activate/start', { body: { inviteToken: firstToken, setupCode: created.body.setupCode } })).status, 401);

  const setup = await call('POST', '/auth/activate/start', { body: { inviteToken, setupCode } });
  const code = codeForStep(setup.body.secret, currentStep());
  const short = await call('POST', '/auth/activate', { body: { inviteToken, setupCode, password: 'short', code } });
  assert.equal(short.status, 400);
  const activated = await call('POST', '/auth/activate', { body: { inviteToken, setupCode, password: PASSWORD, code } });
  assert.equal(activated.status, 204);
  assert.equal((await call('POST', '/auth/activate/start', { body: { inviteToken, setupCode } })).status, 401);

  assert.equal((await call('POST', `/admin/users/${user.id}/invite`, { token })).body.code, 'ALREADY_ACTIVE');

  const grant = { userId: user.id, team: 'U20', event: 'EM', from: day(0), to: day(5), rights: ['READ', 'SIGN'] };
  assert.equal((await call('POST', '/admin/access', { token, body: grant })).body.code, 'HPR_NOT_VERIFIED');
  await call('POST', `/admin/users/${user.id}/verify-hpr`, { token });
  const backwards = await call('POST', '/admin/access', { token, body: { ...grant, from: day(6) } });
  assert.equal(backwards.body.code, 'INVALID_PERIOD');
  const granted = await call('POST', '/admin/access', { token, body: grant });
  assert.equal(granted.status, 201);

  const doctor = { user: { _id: user.id }, secret: setup.body.secret, email };
  const session = (await signIn(doctor)).body;
  assert.equal(session.user.access.status, 'ACTIVE');

  const extended = await call('PATCH', `/admin/access/${granted.body.access.id}`, { token, body: { to: day(9) } });
  assert.equal(extended.body.access.to, day(9));

  // The doctor is still signed in, but the access is gone at once
  assert.equal((await call('POST', `/admin/users/${user.id}/block`, { token })).body.revoked, 1);
  assert.equal((await call('GET', '/auth/me', { token: session.token })).body.user.access, null);
  const late = await call('PATCH', `/admin/access/${granted.body.access.id}`, { token, body: { to: day(20) } });
  assert.equal(late.body.code, 'ACCESS_REVOKED');

  const shown = await call('GET', `/admin/users/${user.id}`, { token });
  assert.equal(shown.body.accesses[0].status, 'REVOKED');

  const log = await call('GET', '/admin/audit', { token });
  assert.ok(log.body.entries.every((entry) => entry.subject === 'New' || entry.actorName === 'New'));
  assert.deepEqual(
    log.body.entries.map((entry) => entry.action).reverse(),
    [
      'USER_CREATED',
      'INVITE_SENT',
      'USER_ACTIVATED',
      'HPR_VERIFIED',
      'ACCESS_GRANTED',
      'ACCESS_PERIOD_CHANGED',
      'USER_BLOCKED',
    ]
  );
});

test('federations and roles are kept apart', async () => {
  const other = await createUser('handball-admin@test.no', 'admin', handball);
  const doctor = await createUser('volley-doctor@test.no', 'doctor', volley);
  const access = await Access.create({
    user: doctor.user._id,
    federation: volley._id,
    team: 'U20',
    event: 'EM',
    from: day(0),
    to: day(5),
    rights: ['READ'],
    grantedBy: other.user._id,
  });

  const { token } = (await signIn(other)).body;
  assert.deepEqual((await call('GET', '/admin/users', { token })).body.users, []);
  assert.deepEqual((await call('GET', '/admin/access', { token })).body.accesses, []);
  assert.deepEqual((await call('GET', '/admin/audit', { token })).body.entries, []);
  assert.equal((await call('POST', `/admin/access/${access.id}/revoke`, { token })).status, 404);
  assert.equal((await call('GET', `/admin/users/${doctor.user.id}`, { token })).status, 404);
  assert.equal((await call('POST', `/admin/users/${doctor.user.id}/block`, { token })).status, 404);

  const doctorToken = (await signIn(doctor)).body.token;
  assert.equal((await call('GET', '/admin/users', { token: doctorToken })).status, 403);
  assert.equal((await call('GET', '/admin/users')).status, 401);
});

test('a failed email does not lose the doctor', async () => {
  const admin = await createUser('mail-admin@test.no', 'admin', volley);
  const { token } = (await signIn(admin)).body;
  const { send } = mailer;
  mailer.send = async () => {
    throw new Error('mail is down');
  };
  const body = { name: 'Unlucky', email: 'unlucky@test.no', hprNumber: '7654321' };
  const created = await call('POST', '/admin/users', { token, body });
  mailer.send = send;
  assert.equal(created.status, 201);
  assert.equal(created.body.inviteSent, false);
});

test('the web admin can pass on the visitor address, others cannot', async () => {
  const body = { email: 'x@test.no', password: 'x' };
  const remaining = async (headers) => {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return Number(response.headers.get('ratelimit-remaining'));
  };
  const own = await remaining({});
  assert.equal(await remaining({ 'X-Client-Ip': '203.0.113.7' }), own - 1);
  assert.equal(await remaining({ 'X-Client-Ip': '203.0.113.7', 'X-Internal-Key': 'wrong' }), own - 2);
  assert.equal(await remaining({ 'X-Client-Ip': '203.0.113.7', 'X-Internal-Key': 'test-internal-key' }), 199);
});

test('the access overview shows what needs a look, and a review is only for what was seen', async () => {
  const federation = await Federation.create({ name: 'Turnforbundet' });
  const admin = await createUser('gym-admin@test.no', 'admin', federation);
  const doctor = await createUser('gym-doctor@test.no', 'doctor', federation);
  const { token } = (await signIn(admin)).body;
  const give = (values) =>
    Access.create({
      user: doctor.user._id, federation: federation._id, team: 'U20', event: 'EM', from: day(0), to: day(30),
      rights: ['READ'], grantedBy: admin.user._id, ...values,
    });
  const [plain, short, long] = [await give(), await give({ to: day(3) }), await give({ to: day(200) })];
  const revoked = await give({ to: day(200), revokedAt: new Date(), revokedBy: admin.user._id });
  const show = async () => (await call('GET', '/admin/access', { token })).body;
  const review = (accesses) => call('POST', '/admin/access/review', { token, body: { accesses } });

  const { accesses, review: before } = await show();
  const flags = Object.fromEntries(accesses.map((access) => [access.id, access.flags]));
  assert.deepEqual(flags, { [plain.id]: [], [short.id]: ['ENDS_SOON'], [long.id]: ['LONG'], [revoked.id]: [] });
  const gone = accesses.find(({ id }) => id === revoked.id);
  assert.deepEqual([gone.status, gone.revokedByName, gone.grantedByName], ['REVOKED', admin.user.name, admin.user.name]);
  assert.deepEqual(before, { last: null, due: true });

  assert.equal((await review([plain.id, short.id])).body.code, 'ACCESS_LIST_CHANGED', 'one was not shown');
  assert.equal((await review([])).status, 400);
  assert.equal((await review([plain.id, short.id, long.id])).status, 204);
  const { review: after } = await show();
  assert.deepEqual([after.due, after.last.name], [false, admin.user.name]);
  assert.equal(await AuditLog.countDocuments({ federation: federation._id, action: 'ACCESS_REVIEWED' }), 1);

  const doctorToken = (await signIn(doctor)).body.token;
  assert.equal((await call('GET', '/admin/access', { token: doctorToken })).status, 403);
  assert.equal((await call('POST', '/admin/access/review', { token: doctorToken, body: { accesses: [plain.id] } })).status, 403);
  assert.deepEqual(accessFlags({ from: '2027-01-01', to: '2027-01-08' }, '2027-01-01'), ['ENDS_SOON']);
});

test('the access log survives parallel writes and reveals tampering', async () => {
  await Promise.all(Array.from({ length: 25 }, (_, i) => writeLog({ action: 'TEST', details: { i } })));
  const intact = await verifyLog();
  assert.equal(intact.ok, true);

  await assert.rejects(AuditLog.updateOne({ seq: 3 }, { action: 'CHANGED' }));
  await assert.rejects(AuditLog.deleteOne({ seq: 3 }));

  // Go around the app and straight into the database
  const raw = AuditLog.collection;
  const original = await raw.findOne({ seq: 3 });
  await raw.updateOne({ seq: 3 }, { $set: { actorName: 'Someone else' } });
  assert.deepEqual(await verifyLog(), { ok: false, brokenAt: 3 });
  await raw.replaceOne({ seq: 3 }, original);
  assert.equal((await verifyLog()).ok, true);
  await raw.deleteOne({ seq: 5 });
  assert.deepEqual(await verifyLog(), { ok: false, brokenAt: 5 });
});
