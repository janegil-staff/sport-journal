// apps/api/test/journal.test.js
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApi } from './helpers.js';

let api;
let models;
let audit;
let patientId;
const people = {};
const now = () => new Date().toISOString();
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const text = { history: 'Hemmelig sykehistorie', assessment: 'Overtråkk', diagnosis: 'Ankel', diagnosisCode: 'l77' };

async function draft(name, content = text) {
  const result = await as(name, 'POST', `/journal/patients/${patientId}/drafts`, { content, consultationAt: now() });
  assert.equal(result.status, 201);
  return result.body.draft;
}
const sign = (name, { id, version }) => as(name, 'POST', `/journal/drafts/${id}/sign`, { version });

before(async () => {
  api = await startApi('journal');
  models = Object.assign(
    {},
    ...(await Promise.all(
      ['Access', 'AuditLog', 'Draft', 'Federation', 'Item', 'Note', 'User'].map((name) => import(`../src/models/${name}.js`))
    ))
  );
  audit = await import('../src/services/audit.js');
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await models.Federation.create({ name: 'Volley' });

  const team = 'U20';
  for (const [name, options] of Object.entries({
    author: {},
    colleague: {},
    other: { team: 'Senior' },
    writer: { rights: ['READ', 'WRITE'] },
    reader: { rights: ['READ'] },
  })) {
    const user = await models.User.create({
      name,
      email: `${name}@test.no`,
      role: 'doctor',
      federations: [federation._id],
      hprNumber: '1234567',
      active: true,
    });
    const access = await models.Access.create({
      user: user._id,
      federation: federation._id,
      team,
      event: 'EM',
      from: todayInOslo(),
      to: todayInOslo(),
      rights: ['READ', 'WRITE', 'SIGN'],
      grantedBy: user._id,
      ...options,
    });
    people[name] = { user, access, token: await api.tokenFor(user) };
  }
  const created = await as('author', 'POST', '/patients', {
    accessId: people.author.access.id,
    name: 'Nora Test',
    birthDate: '2008-03-14',
  });
  patientId = created.body.patient.id;
});

after(() => api?.stop());

test('a draft is private, saved in order, and becomes one signed note', async () => {
  const first = await draft('author');
  assert.equal((await as('colleague', 'GET', `/journal/drafts/${first.id}`)).status, 404);
  assert.deepEqual((await as('colleague', 'GET', `/journal/patients/${patientId}`)).body.drafts, []);

  const saved = await as('author', 'PUT', `/journal/drafts/${first.id}`, {
    version: first.version,
    consultationAt: now(),
    content: { ...text, plan: 'Hvile' },
  });
  assert.equal(saved.status, 200);
  const old = await as('author', 'PUT', `/journal/drafts/${first.id}`, {
    version: first.version,
    consultationAt: now(),
    content: {},
  });
  assert.equal(old.body.code, 'DRAFT_CHANGED');
  assert.equal((await sign('author', first)).body.code, 'DRAFT_CHANGED');

  const results = await Promise.all([1, 2, 3].map(() => sign('author', saved.body.draft)));
  assert.ok(results.some(({ status }) => status === 201));
  assert.equal(await models.Note.countDocuments({ patient: patientId }), 1);
  assert.equal(await models.Draft.countDocuments(), 0);

  const { note } = (await as('colleague', 'GET', `/journal/notes/${first.id}`)).body;
  assert.equal(note.content.plan, 'Hvile');
  assert.equal(note.content.diagnosisCode, 'L77');
  assert.equal(note.authorHpr, '1234567');
  assert.equal(note.intact, true);
});

test('incomplete notes stay drafts', async () => {
  const cases = [
    [{ history: '  \n ' }, now(), 'NOTE_EMPTY'],
    [{ history: 'x', diagnosisCode: '77L' }, now(), 'INVALID_DIAGNOSIS_CODE'],
    [{ history: 'x' }, new Date(Date.now() + 3600000).toISOString(), 'INVALID_CONSULTATION'],
  ];
  for (const [content, consultationAt, code] of cases) {
    const { body } = await as('author', 'POST', `/journal/patients/${patientId}/drafts`, { content, consultationAt });
    assert.equal((await sign('author', body.draft)).body.code, code);
    assert.equal((await as('author', 'DELETE', `/journal/drafts/${body.draft.id}`)).status, 204);
  }
});

test('a correction keeps the earlier version', async () => {
  const { id } = (await sign('author', await draft('author'))).body.note;
  const correction = { consultationAt: now(), content: { ...text, assessment: 'Brudd' }, reason: 'Nytt røntgenbilde' };
  const correct = (name, noteId, body) => as(name, 'POST', `/journal/notes/${noteId}/corrections`, body);

  assert.equal((await correct('author', id, { ...correction, reason: ' ' })).body.code, 'REASON_MISSING');
  assert.equal((await correct('colleague', id, correction)).body.code, 'NOT_AUTHOR');
  const both = await Promise.all([correct('author', id, correction), correct('author', id, correction)]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [201, 409]);
  assert.equal((await correct('author', id, correction)).body.code, 'NOTE_CHANGED');

  const shown = (await as('colleague', 'GET', `/journal/notes/${id}`)).body;
  assert.equal(shown.note.version, 2);
  assert.equal(shown.note.content.assessment, 'Brudd');
  assert.equal(shown.note.reason, 'Nytt røntgenbilde');
  assert.equal(shown.earlier[0].content.assessment, 'Overtråkk');
  assert.equal(shown.canCorrect, false);
  assert.equal((await as('author', 'GET', `/journal/notes/${id}`)).body.canCorrect, true);

  const { notes } = (await as('author', 'GET', `/journal/patients/${patientId}`)).body;
  assert.equal(notes.filter((note) => note.version === 2).length, 1);
  assert.ok(!notes.some((note) => note.id === id));
});

test('signed notes cannot be changed unnoticed', async () => {
  const { id } = (await sign('author', await draft('author'))).body.note;
  const note = await models.Note.findById(id);
  note.team = 'Changed';
  await assert.rejects(note.save());
  await assert.rejects(models.Note.updateOne({ _id: id }, { team: 'Changed' }));
  await assert.rejects(models.Note.deleteOne({ _id: id }));

  // Straight into the database
  await models.Note.collection.updateOne({ _id: note._id }, { $set: { authorName: 'Someone else' } });
  assert.equal((await as('author', 'GET', `/journal/notes/${id}`)).body.note.intact, false);
  await models.Note.collection.updateOne({ _id: note._id }, { $set: { authorName: 'author', content: 'broken' } });
  const { notes } = (await as('author', 'GET', `/journal/patients/${patientId}`)).body;
  assert.equal(notes.find((listed) => listed.id === id).intact, false);
});

test('place and type of contact are part of the signature, and older notes stay valid', async () => {
  const { decryptJson, encryptJson } = await import('../src/services/journal.js');
  const write = async (extra) => {
    const body = { content: { history: 'Vred ankelen', ...extra }, consultationAt: new Date().toISOString() };
    const started = (await as('author', 'POST', `/journal/patients/${patientId}/drafts`, body)).body.draft;
    return (await sign('author', started)).body.note.id;
  };
  const read = async (id) => (await as('author', 'GET', `/journal/notes/${id}`)).body.note;
  const change = async (id, values) => {
    const note = await models.Note.findById(id);
    const content = encryptJson({ ...decryptJson(note.content), ...values });
    await models.Note.collection.updateOne({ _id: note._id }, { $set: { content } });
  };

  const id = await write({ place: ' Praha ', contact: 'PHONE' });
  const { content, intact } = await read(id);
  assert.deepEqual([content.place, content.contact, intact], ['Praha', 'PHONE', true]);
  await change(id, { place: 'Oslo' });
  assert.equal((await read(id)).intact, false);

  // As notes were stored before these fields existed
  const old = await write({});
  await change(old, { place: undefined, contact: undefined });
  assert.equal((await read(old)).intact, true);
  await change(old, { place: 'Oslo' });
  assert.equal((await read(old)).intact, false);

  const only = { content: { place: 'Praha', contact: 'VIDEO' }, consultationAt: new Date().toISOString() };
  const empty = (await as('author', 'POST', `/journal/patients/${patientId}/drafts`, only)).body.draft;
  assert.equal((await sign('author', empty)).body.code, 'NOTE_EMPTY');
  await as('author', 'DELETE', `/journal/drafts/${empty.id}`);
});

test('CAVE and medicines are ended, not deleted', async () => {
  const path = `/journal/patients/${patientId}/items`;
  const cave = await as('author', 'POST', path, { type: 'CAVE', name: 'Penicillin', details: 'Utslett' });
  const medicine = { substance: 'Ibuprofen', strength: '400 mg', indication: 'Smerter' };
  await as('author', 'POST', path, { type: 'MEDICATION', name: 'Ibux', medicine });
  await as('author', 'POST', path, { type: 'CONSENT', name: 'x', medicine });
  assert.equal((await as('colleague', 'POST', `/journal/items/${cave.body.item.id}/end`)).status, 204);

  const journal = (await as('reader', 'GET', `/journal/patients/${patientId}`)).body;
  assert.equal(journal.cave[0].name, 'Penicillin');
  assert.ok(journal.cave[0].endedAt);
  assert.equal(journal.medications[0].endedAt, null);
  assert.deepEqual([journal.medications[0].strength, journal.medications[0].dose], ['400 mg', '']);
  assert.equal(journal.consents[0].strength, undefined, 'only medicines have a strength');
  assert.equal(journal.canWrite, false);
});

test('other teams and missing rights are stopped everywhere', async () => {
  const unsigned = await draft('author');
  const { id } = (await sign('author', await draft('author'))).body.note;
  const item = await models.Item.findOne();
  const note = { content: text, consultationAt: now() };

  const requests = {
    WRITE: [
      ['POST', `/journal/patients/${patientId}/drafts`, note],
      ['POST', `/journal/patients/${patientId}/items`, { type: 'CAVE', name: 'x' }],
      ['POST', `/journal/items/${item.id}/end`],
      ['PUT', `/journal/drafts/${unsigned.id}`, { ...note, version: 0 }],
      ['DELETE', `/journal/drafts/${unsigned.id}`],
    ],
    SIGN: [
      ['POST', `/journal/drafts/${unsigned.id}/sign`, { version: 0 }],
      ['POST', `/journal/notes/${id}/corrections`, { ...note, reason: 'x' }],
    ],
    READ: [
      ['GET', `/journal/patients/${patientId}`],
      ['GET', `/journal/notes/${id}`],
    ],
  };
  for (const request of Object.values(requests).flat()) {
    assert.equal((await as('other', ...request)).status, 404, `other: ${request[0]} ${request[1]}`);
  }
  for (const request of [...requests.WRITE, ...requests.SIGN]) {
    assert.equal((await as('reader', ...request)).status, 403, `reader: ${request[0]} ${request[1]}`);
  }
  for (const request of requests.SIGN) assert.equal((await as('writer', ...request)).status, 403);

  // An author who has lost the access can't reach their own draft either
  await models.Access.updateOne({ _id: people.author.access._id }, { revokedAt: new Date() });
  assert.equal((await as('author', 'GET', `/journal/drafts/${unsigned.id}`)).body.code, 'NO_ACCESS');
});

test('nothing readable is stored, and everything is logged', async () => {
  for (const model of ['Note', 'Draft', 'Item', 'AuditLog']) {
    const stored = JSON.stringify(await models[model].find().lean());
    for (const secret of ['Hemmelig', 'Penicillin', 'Smerter', 'røntgenbilde']) {
      assert.ok(!stored.includes(secret), `${secret} is readable in ${model}`);
    }
  }
  const actions = await models.AuditLog.distinct('action');
  for (const action of ['JOURNAL_OPENED', 'NOTE_OPENED', 'NOTE_SIGNED', 'NOTE_CORRECTED', 'ITEM_ADDED', 'ITEM_ENDED', 'DRAFT_CREATED', 'DRAFT_DELETED']) {
    assert.ok(actions.includes(action), action);
  }
  assert.equal((await audit.verifyLog()).ok, true);
});
