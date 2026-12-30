// apps/api/test/blocks.test.js
// Blocking (helsepersonelloven § 29) and lawful deletion (§§ 43 and 44)
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { startApi } from './helpers.js';

let api;
let models;
let backup;
let storage;
let target;
let folder;
let missingNotes;
let patientId;
const people = {};
const all = ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT'];
const now = () => new Date().toISOString();
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const journal = async (name) => (await as(name, 'GET', `/journal/patients/${patientId}`)).body;
const block = (name, body) =>
  as(name, 'POST', `/journal/patients/${patientId}/blocks`, { wish: 'Sa det selv', everyone: true, ...body });
const open = (name, body = { kind: 'EMERGENCY', reason: 'Bevisstløs' }) =>
  as(name, 'POST', `/journal/patients/${patientId}/override`, body);
const remove = (name, kind, id, more) =>
  as(name, 'POST', '/journal/deletions', {
    kind, id, ground: 'MISLEADING', requestedBy: 'PATIENT', reason: 'Gjaldt en annen episode', confirmed: true, ...more,
  });
const pdf = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>endobj
trailer<</Root 1 0 R/Size 4>>
%%EOF`);
const upload = async (name, draftId) =>
  (await as(name, 'POST', `/journal/patients/${patientId}/files`, { data: pdf.toString('base64'), caption: 'Epikrise', draftId })).body.file;

async function note(name, { withFile = false } = {}) {
  const body = { content: { history: 'Hemmelig historie', diagnosis: 'Ankel' }, consultationAt: now() };
  const { draft } = (await as(name, 'POST', `/journal/patients/${patientId}/drafts`, body)).body;
  const file = withFile ? await upload(name, draft.id) : null;
  await as(name, 'POST', `/journal/drafts/${draft.id}/sign`, { version: draft.version });
  return { id: draft.id, file };
}

before(async () => {
  api = await startApi('blocks');
  ({ models } = (await import('mongoose')).default);
  backup = await import('../src/services/backup.js');
  ({ missingNotes } = await import('../src/services/deletions.js'));
  const files = await import('../src/services/storage.js');
  storage = files.storage;
  folder = await mkdtemp(join(tmpdir(), 'sportjournal-blocks-'));
  target = files.folderStorage(folder);
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await models.Federation.create({ name: 'Volley' });
  for (const [name, options] of Object.entries({
    author: {},
    colleague: {},
    third: {},
    responsible: { rights: [...all, 'RESPONSIBLE'] },
    reader: { rights: ['READ'] },
    outsider: { team: 'Senior' },
  })) {
    const user = await models.User.create({
      name, email: `${name}@test.no`, role: 'doctor', federations: [federation._id], hprNumber: '1234567', active: true,
    });
    const access = await models.Access.create({
      user: user._id, federation: federation._id, team: 'U20', event: 'EM', from: todayInOslo(), to: todayInOslo(),
      rights: all, grantedBy: user._id, ...options,
    });
    people[name] = { user, access, token: await api.tokenFor(user) };
  }
});

// Each test has its own patient
beforeEach(async () => {
  const body = { accessId: people.author.access.id, name: `Nora ${Math.random()}`, birthDate: '2008-03-14' };
  patientId = (await as('author', 'POST', '/patients', body)).body.patient.id;
});

after(async () => {
  await api?.stop();
  if (folder) await rm(folder, { recursive: true, force: true });
});

test('a blocked note is hidden with its files, but the doctor sees that something is blocked', async () => {
  const hidden = await note('author', { withFile: true });
  const shown = await note('author');
  assert.equal((await block('author', { noteId: hidden.id })).status, 201);

  const seen = await journal('colleague');
  assert.equal(seen.blocked, true);
  assert.deepEqual(seen.notes.map(({ id }) => id), [shown.id]);
  assert.deepEqual([seen.blocks, seen.canEndBlocks], [[], false], 'nothing about what is blocked');
  for (const path of [
    `/journal/notes/${hidden.id}`,
    `/journal/files/${hidden.file.id}`,
    `/journal/files/${hidden.file.id}/pages/1`,
    `/export/patients/${patientId}/journal?purpose=PATIENT`,
    `/export/patients/${patientId}/access-log?purpose=PATIENT`,
  ]) {
    const { status, body } = await as('colleague', 'GET', path);
    assert.deepEqual([status, body.code], [403, 'BLOCKED'], path);
  }

  const own = await journal('author');
  assert.equal(own.blocked, false);
  assert.equal(own.notes.length, 2);
  assert.equal(own.blocks[0].wish, 'Sa det selv');
  assert.equal((await api.raw(`/export/patients/${patientId}/journal?purpose=PATIENT`, people.author.token)).status, 200);
});

test('the whole journal can be blocked for certain doctors, who still see what they wrote', async () => {
  await note('author');
  const own = await note('colleague');
  await as('author', 'POST', `/journal/patients/${patientId}/items`, { type: 'CAVE', name: 'Penicillin' });
  const loose = await upload('author');
  const { doctors } = (await as('author', 'GET', `/journal/patients/${patientId}/doctors`)).body;
  assert.deepEqual(doctors.map(({ name }) => name), ['colleague', 'reader', 'responsible', 'third'], 'not other teams');

  assert.equal((await block('author', { everyone: false })).body.code, 'CHOOSE_DOCTORS');
  assert.equal((await block('author', { everyone: false, users: [people.outsider.user.id] })).body.code, 'CHOOSE_DOCTORS');
  assert.equal((await block('author', { wish: ' ' })).body.code, 'REASON_MISSING');
  assert.equal((await block('reader', {})).body.code, 'NO_ACCESS');
  await block('author', { everyone: false, users: [people.colleague.user.id] });

  const seen = await journal('colleague');
  assert.deepEqual([seen.blocked, seen.cave.length, seen.files.length], [true, 0, 0]);
  assert.deepEqual(seen.notes.map(({ id }) => id), [own.id]);
  assert.equal((await as('colleague', 'GET', `/journal/files/${loose.id}`)).body.code, 'BLOCKED');
  assert.equal((await journal('third')).notes.length, 2, 'others are not affected');
});

test('an emergency opens it for one hour, with a reason, and is visible afterwards', async () => {
  const { id } = await note('author');
  assert.equal((await open('colleague')).body.code, 'NOT_BLOCKED');
  await block('author', {});
  assert.equal((await open('colleague', { kind: 'EMERGENCY', reason: ' ' })).body.code, 'REASON_MISSING');
  assert.equal((await open('colleague')).status, 201);

  const seen = await journal('colleague');
  assert.equal(seen.notes.length, 1);
  assert.ok(new Date(seen.overrideUntil) > new Date());
  assert.equal((await as('colleague', 'GET', `/journal/notes/${id}`)).status, 200);
  assert.equal((await as('third', 'GET', `/journal/notes/${id}`)).body.code, 'BLOCKED', 'only for the one who asked');

  // It doesn't give the right to end the block
  const [{ id: blockId }] = (await journal('author')).blocks;
  assert.equal((await as('colleague', 'POST', `/journal/blocks/${blockId}/end`)).body.code, 'BLOCKED');

  const { overrides } = await journal('author');
  assert.deepEqual([overrides[0].name, overrides[0].kind, overrides[0].reason], ['colleague', 'EMERGENCY', 'Bevisstløs']);
  await models.Override.collection.updateMany({}, { $set: { until: new Date(Date.now() - 1000) } });
  assert.equal((await as('colleague', 'GET', `/journal/notes/${id}`)).body.code, 'BLOCKED');
});

test('a block is ended by a doctor who is not shut out, or by the appointed doctor', async () => {
  await note('author');
  for (const name of ['author', 'responsible']) {
    await block('author', {});
    const [{ id }] = (await journal('author')).blocks;
    assert.equal((await as('third', 'POST', `/journal/blocks/${id}/end`)).body.code, 'BLOCKED');
    assert.equal((await as('outsider', 'POST', `/journal/blocks/${id}/end`)).status, 404);
    assert.equal((await as(name, 'POST', `/journal/blocks/${id}/end`)).status, 204);
    assert.equal((await journal('third')).blocked, false);
  }
  assert.equal(await models.Block.countDocuments({ patient: patientId }), 2, 'the history is kept');
});

test('the one who signed can delete a note with every version and file', async () => {
  const { id, file } = await note('author', { withFile: true });
  const other = await note('author');
  const correction = { content: { history: 'Ny' }, consultationAt: now(), reason: 'Skrivefeil' };
  await as('author', 'POST', `/journal/notes/${id}/corrections`, correction);
  const { path } = await models.File.findById(file.id);

  assert.equal((await remove('colleague', 'NOTE', id)).body.code, 'NOT_AUTHOR');
  assert.equal((await remove('outsider', 'NOTE', id)).status, 404);
  assert.equal((await remove('author', 'NOTE', id, { confirmed: false })).status, 400);
  assert.equal((await remove('author', 'NOTE', id, { reason: '' })).body.code, 'REASON_MISSING');
  assert.equal((await remove('author', 'FILE', file.id)).body.code, 'FILE_IN_NOTE');
  assert.equal((await remove('author', 'NOTE', id)).status, 204);

  assert.equal((await as('author', 'GET', `/journal/notes/${id}`)).status, 404);
  assert.deepEqual((await journal('author')).notes.map((left) => left.id), [other.id]);
  assert.equal(await models.Note.countDocuments({ patient: patientId }), 1);
  assert.equal(await storage.has(path), false);

  // The log says that it happened, not what the note said or why
  const entry = await models.AuditLog.findOne({ action: 'ENTRY_DELETED', patient: patientId }).lean();
  assert.equal(entry.details.notes.length, 2);
  assert.ok(!JSON.stringify(entry).includes('Hemmelig') && !JSON.stringify(entry).includes('episode'));
  assert.equal((await journal('responsible')).deletions[0].reason, 'Gjaldt en annen episode');
  assert.deepEqual((await journal('author')).deletions, []);
  assert.deepEqual(await missingNotes(), [], 'a lawful deletion is not a missing note');
});

test('the appointed doctor can correct and delete for somebody else', async () => {
  const { id } = await note('author');
  const shown = (await as('responsible', 'GET', `/journal/notes/${id}`)).body;
  assert.deepEqual([shown.canCorrect, shown.canDelete], [true, true]);
  assert.deepEqual([(await as('colleague', 'GET', `/journal/notes/${id}`)).body.canDelete], [false]);
  const correction = { content: { history: 'Rettet' }, consultationAt: now(), reason: 'Legen har sluttet' };
  assert.equal((await as('responsible', 'POST', `/journal/notes/${id}/corrections`, correction)).status, 201);
  assert.equal((await as('author', 'GET', `/journal/notes/${id}`)).body.note.authorName, 'responsible');
  assert.equal((await remove('responsible', 'NOTE', id)).status, 204);

  const item = (await as('author', 'POST', `/journal/patients/${patientId}/items`, { type: 'CAVE', name: 'Feil' })).body.item;
  const file = await upload('author');
  assert.equal((await remove('author', 'ITEM', item.id)).status, 204);
  assert.equal((await remove('responsible', 'FILE', file.id)).status, 204);
  const { cave, files } = await journal('author');
  assert.deepEqual([cave, files], [[], []]);
});

test('refusals and assessments are kept and cannot be ended', async () => {
  for (const [type, list] of [['REFUSAL', 'refusals'], ['RETENTION', 'retention']]) {
    const body = { type, name: 'Beslutning', details: 'Begrunnelse' };
    const { item } = (await as('author', 'POST', `/journal/patients/${patientId}/items`, body)).body;
    assert.equal((await as('author', 'POST', `/journal/items/${item.id}/end`)).body.code, 'NOT_ALLOWED');
    assert.equal((await journal('colleague'))[list][0].details, 'Begrunnelse');
  }
});

test('nothing readable is stored', async () => {
  await note('author');
  await block('author', {});
  await open('colleague');
  await remove('author', 'NOTE', (await note('author')).id);
  for (const model of ['Block', 'Override', 'Deletion', 'AuditLog']) {
    const stored = JSON.stringify(await models[model].find().lean());
    for (const secret of ['Sa det selv', 'Bevisstløs', 'annen episode']) assert.ok(!stored.includes(secret), `${secret} in ${model}`);
  }
});

test('an older backup does not bring back what was lawfully deleted', async () => {
  const gone = await note('author', { withFile: true });
  const kept = await note('author');
  const old = await backup.backUp({ from: storage, target });
  assert.equal((await remove('author', 'NOTE', gone.id)).status, 204);
  await backup.backUp({ from: storage, target });

  await Promise.all(Object.values(models).map((model) => model.collection.deleteMany({})));
  const result = await backup.restore({ name: old.name, from: target, target: storage });
  // Nobody is signed in after a restore
  for (const [name, person] of Object.entries(people)) people[name].token = await api.tokenFor(person.user);
  assert.ok(result.repeated >= 1);
  assert.equal(await models.Note.countDocuments({ root: gone.id }), 0);
  assert.equal(await models.Note.countDocuments({ root: kept.id }), 1);
  const checked = await backup.checkData({ storage });
  assert.deepEqual([checked.ok, checked.missing], [true, []]);

  // Somebody removes a note straight in the database
  await models.Note.collection.deleteOne({ root: (await models.Note.findOne({ root: kept.id })).root });
  assert.deepEqual((await backup.checkData({ storage })).missing, [kept.id]);
  assert.deepEqual((await backup.backUp({ from: storage, target })).missing, [kept.id]);
});

test('copies of deleted files are removed from the backup after 35 days', async () => {
  const { file } = await note('author', { withFile: true });
  const { path } = await models.File.findById(file.id);
  const later = (days) => new Date(Date.now() + days * 24 * 3600000);
  await backup.backUp({ from: storage, target });
  const { note: root } = await models.File.findById(file.id);
  await remove('author', 'NOTE', String(root));
  await backup.backUp({ from: storage, target, now: later(30) });
  assert.equal(await target.has(`files/${path}`), true);
  await backup.backUp({ from: storage, target, now: later(36) });
  assert.equal(await target.has(`files/${path}`), false);
});
