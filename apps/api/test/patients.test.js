// apps/api/test/patients.test.js
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApi } from './helpers.js';

let api;
let models;
let lib;
const people = {};
const federations = {};

const day = (offset) => lib.todayInOslo(new Date(Date.now() + offset * 86400000));

function idNumber(sixDigits, start = 500) {
  for (let individual = start; ; individual += 1) {
    const number = lib.completeIdNumber(`${sixDigits}${individual}`);
    if (number) return number;
  }
}

async function doctor(name, federation, team, options = {}) {
  const user = await models.User.create({
    name,
    email: `${name}@test.no`,
    role: 'doctor',
    federations: [federation._id],
    active: true,
  });
  const access = await models.Access.create({
    user: user._id,
    federation: federation._id,
    team,
    event: 'EM',
    from: day(options.from ?? 0),
    to: day(options.to ?? 5),
    rights: options.rights ?? ['READ', 'WRITE'],
    grantedBy: user._id,
  });
  people[name] = { user, access, token: await api.tokenFor(user) };
}

const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const register = (name, patient) =>
  as(name, 'POST', '/patients', { accessId: people[name].access.id, birthDate: '2008-03-14', ...patient });
const search = async (name, query) => (await as(name, 'POST', '/patients/search', { query })).body.patients;

before(async () => {
  api = await startApi('patients');
  models = {
    ...(await import('../src/models/Access.js')),
    ...(await import('../src/models/AuditLog.js')),
    ...(await import('../src/models/Federation.js')),
    ...(await import('../src/models/Patient.js')),
    ...(await import('../src/models/User.js')),
  };
  lib = {
    ...(await import('../src/lib/dates.js')),
    ...(await import('../src/lib/idNumber.js')),
    ...(await import('../src/services/teams.js')),
  };
  federations.volley = await models.Federation.create({ name: 'Volley' });
  federations.handball = await models.Federation.create({ name: 'Handball' });
  await doctor('u20', federations.volley, 'U20-landslaget');
  await doctor('senior', federations.volley, 'A-landslaget');
  await doctor('handball', federations.handball, 'U20-landslaget');
  await doctor('reader', federations.volley, 'U20-landslaget', { rights: ['READ'] });
  await doctor('upcoming', federations.volley, 'U20-landslaget', { from: 2 });
  await doctor('expired', federations.volley, 'U20-landslaget', { from: -5, to: -1 });
});

after(() => api?.stop());

test('identity numbers are checked', () => {
  const plain = idNumber('140308');
  assert.deepEqual(lib.readIdNumber(plain), { day: 14, month: 3, year: 8 });
  assert.deepEqual(lib.readIdNumber(idNumber('540308')), { day: 14, month: 3, year: 8 }); // D-nummer
  const wrong = plain.slice(0, 10) + ((Number(plain[10]) + 1) % 10);
  assert.equal(lib.readIdNumber(wrong), null);
  assert.equal(lib.readIdNumber('00000000000'), null);
  const synthetic = idNumber('148308');
  assert.deepEqual(lib.readIdNumber(synthetic), { day: 14, month: 3, year: 8 });
  assert.equal(lib.readIdNumber(synthetic, { allowSynthetic: false }), null);
});

test('a patient is registered, found and opened by their own team only', async () => {
  const number = idNumber('148308');
  const created = await register('u20', { name: 'Nora Prøve-Hansen', idNumber: number, phone: '+47 900 00 000' });
  assert.equal(created.status, 201);
  const { id } = created.body.patient;

  for (const query of ['', 'nora', 'hans', 'HANSEN nora', number, `${number.slice(0, 6)} ${number.slice(6)}`]) {
    assert.deepEqual((await search('u20', query)).map((patient) => patient.id), [id], `query "${query}"`);
  }
  for (const query of ['ora', '.*', number.slice(0, 6)]) assert.deepEqual(await search('u20', query), []);
  assert.equal((await as('u20', 'GET', `/patients/${id}`)).body.patient.idNumber, number);

  for (const other of ['senior', 'handball']) {
    assert.deepEqual(await search(other, number), []);
    assert.equal((await as(other, 'GET', `/patients/${id}`)).status, 404);
  }
  for (const other of ['upcoming', 'expired']) {
    assert.equal((await as(other, 'POST', '/patients/search', {})).body.code, 'NO_ACCESS');
    assert.equal((await as(other, 'GET', `/patients/${id}`)).body.code, 'NO_ACCESS');
  }

  // The number is not readable in the database
  const raw = await models.Patient.collection.findOne({ nameKey: 'nora prøve hansen' });
  assert.ok(!JSON.stringify(raw).includes(number));
});

test('duplicates are stopped, also when registered at the same moment', async () => {
  const number = idNumber('029107');
  const patient = { name: 'Emil Test', birthDate: '2007-11-02', idNumber: number };
  assert.equal((await register('u20', patient)).status, 201);

  const same = await register('u20', { ...patient, name: 'E. Test' });
  assert.equal(same.body.code, 'DUPLICATE');
  assert.equal(same.body.patients[0].name, 'Emil Test');

  const otherTeam = await register('senior', patient);
  assert.equal(otherTeam.body.code, 'DUPLICATE_OTHER_TEAM');
  assert.equal(otherTeam.body.patients, undefined);

  // Federations are separate registers and learn nothing about each other
  assert.equal((await register('handball', patient)).status, 201);

  const withoutNumber = { name: 'emil  test', birthDate: '2007-11-02' };
  assert.equal((await register('u20', withoutNumber)).body.code, 'POSSIBLE_DUPLICATE');
  assert.equal((await register('senior', withoutNumber)).status, 201);
  assert.equal((await register('u20', { ...withoutNumber, confirmDuplicate: true })).status, 201);

  const race = { name: 'Same Time', idNumber: idNumber('148308', 700) };
  const results = await Promise.all([register('u20', race), register('u20', race), register('u20', race)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409, 409]);
});

test('wrong details are refused', async () => {
  const code = async (patient) => (await register('u20', { name: 'Wrong', ...patient })).body.code;
  assert.equal(await code({ idNumber: '12345678901' }), 'INVALID_ID_NUMBER');
  assert.equal(await code({ idNumber: idNumber('158308') }), 'ID_BIRTHDATE_MISMATCH');
  assert.equal(await code({ birthDate: '2008-02-31' }), 'INVALID_BIRTHDATE');
  assert.equal(await code({ birthDate: day(1) }), 'INVALID_BIRTHDATE');
  assert.equal(await code({ email: 'not-an-email' }), 'INVALID_INPUT');
  const wrongTeam = await register('u20', { name: 'Wrong', accessId: people.senior.access.id });
  assert.equal(wrongTeam.body.code, 'NO_ACCESS');
});

test('changes need the right, and never overwrite someone else', async () => {
  const { patient } = (await register('u20', { name: 'Before Change', club: 'Old', guardian: { name: 'Mum' } })).body;
  assert.equal((await as('reader', 'GET', `/patients/${patient.id}`)).body.patient.canEdit, false);
  assert.equal((await as('reader', 'PUT', `/patients/${patient.id}`, patient)).body.code, 'NO_ACCESS');

  const changed = await as('u20', 'PUT', `/patients/${patient.id}`, { ...patient, name: 'After Change', club: '' });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.patient.club, '');
  assert.equal(changed.body.patient.guardian.name, 'Mum');
  assert.equal((await search('u20', 'after')).length, 1);

  const old = await as('u20', 'PUT', `/patients/${patient.id}`, { ...patient, name: 'Too Late' });
  assert.equal(old.body.code, 'PATIENT_CHANGED');

  const entry = await models.AuditLog.findOne({ action: 'PATIENT_UPDATED' }).lean();
  assert.deepEqual(entry.details.fields.sort(), ['club', 'name']);
  assert.equal(entry.basis, 'U20-landslaget, EM');
  assert.ok(!JSON.stringify(entry).includes('After'));
});

test('blocking a doctor closes the register immediately', async () => {
  await doctor('blocked', federations.volley, 'U20-landslaget');
  assert.ok((await search('blocked', '')).length > 0);
  await models.Access.updateOne({ _id: people.blocked.access._id }, { revokedAt: new Date() });
  assert.equal((await as('blocked', 'POST', '/patients/search', {})).body.code, 'NO_ACCESS');
});

test('admins manage teams but never see patients', async () => {
  const user = await models.User.create({
    name: 'Admin',
    email: 'admin@test.no',
    role: 'admin',
    federations: [federations.volley._id],
    active: true,
  });
  people.admin = { user, token: await api.tokenFor(user) };
  assert.equal((await as('admin', 'POST', '/patients/search', {})).status, 403);
  assert.deepEqual((await as('admin', 'GET', '/admin/teams')).body.teams, ['A-landslaget', 'U20-landslaget']);
  assert.equal(await lib.matchTeam(federations.volley._id, 'u20 Landslaget'), 'U20-landslaget');

  const { entries } = (await as('admin', 'GET', '/admin/audit')).body;
  const listed = entries.find(({ action }) => action === 'PATIENTS_LISTED');
  assert.ok(listed.details.count > 0);
  assert.equal(listed.details.patients, undefined);
});

test('an older app does not remove the regular doctor', async () => {
  const regularDoctor = { name: 'Fastlege Test', office: 'Legesenteret', phone: '+47 11 22 33 44' };
  const { patient } = (await register('u20', { name: 'Har Fastlege', birthDate: '2001-01-01', regularDoctor })).body;
  assert.deepEqual(patient.regularDoctor, regularDoctor);
  const change = (body) => as('u20', 'PUT', `/patients/${patient.id}`, { name: 'Har Fastlege', birthDate: '2001-01-01', ...body });
  const old = await change({ version: patient.version, club: 'Ny klubb' });
  assert.deepEqual(old.body.patient.regularDoctor, regularDoctor);
  const cleared = await change({ version: old.body.patient.version, regularDoctor: { name: '', office: '', phone: '' } });
  assert.deepEqual(cleared.body.patient.regularDoctor, { name: '', office: '', phone: '' });
});
