// apps/api/test/handover.test.js
// Handing over journals (pasientjournalforskriften § 17), and deleting a whole patient
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { startApi } from './helpers.js';

let api;
let models;
let backup;
let storage;
let target;
let folder;
let patientId;
const people = {};
const all = ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT'];
const now = () => new Date().toISOString();
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const team = (name) => `/export/teams/${people[name].access.id}`;
const archive = (name, ...ids) => api.raw(`${team(name)}/archive?patients=${ids}&language=no`, people[name].token);
const remove = (name, body) =>
  as(name, 'POST', `/journal/patients/${patientId}/delete`, { ground: 'HANDED_OVER', recipient: 'Norsk helsearkiv', reason: 'Forbundet er lagt ned', confirmed: true, ...body });
const pdf = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>endobj
trailer<</Root 1 0 R/Size 4>>
%%EOF`);

// Reads the list at the end of the zip file, like other programs do
async function unzip(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  const zip = Buffer.from(await response.arrayBuffer());
  const end = zip.lastIndexOf(Buffer.from('504b0506', 'hex'));
  const files = {};
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i += 1) {
    const [method, size] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20)];
    const [nameSize, extra, comment, local] = [28, 30, 32].map((o) => zip.readUInt16LE(at + o)).concat(zip.readUInt32LE(at + 42));
    const name = zip.toString('utf8', at + 46, at + 46 + nameSize);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const bytes = zip.subarray(start, start + size);
    files[name] = method ? inflateRawSync(bytes) : bytes;
    at += 46 + nameSize + extra + comment;
  }
  return files;
}

async function textOf(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const document = await task.promise;
  let text = '';
  for (let number = 1; number <= document.numPages; number += 1) {
    const { items } = await (await document.getPage(number)).getTextContent();
    text += items.map(({ str }) => str).join(' ');
  }
  await task.destroy();
  return text.replace(/\s+/g, ' ');
}

const draft = async (name) =>
  (await as(name, 'POST', `/journal/patients/${patientId}/drafts`, { content: { history: 'Vred ankelen' }, consultationAt: now() })).body.draft;
async function note(name) {
  const started = await draft(name);
  const { file } = (await as(name, 'POST', `/journal/patients/${patientId}/files`, { data: pdf.toString('base64'), caption: 'Epikrise', draftId: started.id })).body;
  await as(name, 'POST', `/journal/drafts/${started.id}/sign`, { version: started.version });
  return { id: started.id, file };
}

before(async () => {
  api = await startApi('handover');
  ({ models } = (await import('mongoose')).default);
  backup = await import('../src/services/backup.js');
  const files = await import('../src/services/storage.js');
  storage = files.storage;
  folder = await mkdtemp(join(tmpdir(), 'sportjournal-handover-'));
  target = files.folderStorage(folder);
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await models.Federation.create({ name: 'Volley' });
  for (const [name, options] of Object.entries({
    author: {},
    colleague: {},
    responsible: { rights: [...all, 'RESPONSIBLE'] },
    outsider: { team: 'Senior', rights: [...all, 'RESPONSIBLE'] },
  })) {
    const user = await models.User.create({
      name: `Dr ${name}`, email: `${name}@test.no`, role: 'doctor', federations: [federation._id], hprNumber: '1234567', active: true,
    });
    const access = await models.Access.create({
      user: user._id, federation: federation._id, team: 'U20', event: 'EM', from: todayInOslo(), to: todayInOslo(), rights: all, grantedBy: user._id, ...options,
    });
    people[name] = { user, access, token: await api.tokenFor(user) };
  }
});

beforeEach(async () => {
  const body = { accessId: people.author.access.id, name: `Nora ${Math.random()}`, birthDate: '2008-03-14' };
  patientId = (await as('author', 'POST', '/patients', body)).body.patient.id;
});

after(async () => {
  await api?.stop();
  if (folder) await rm(folder, { recursive: true, force: true });
});

test('the archive file has one PDF/A for each patient, also what is blocked, and a list', async () => {
  await note('author');
  await as('author', 'POST', `/journal/patients/${patientId}/blocks`, { everyone: true, wish: 'Ikke vis til andre' });
  const first = patientId;
  const other = (await as('author', 'POST', '/patients', { accessId: people.author.access.id, name: '=Ola "Test"', birthDate: '2009-01-02' })).body.patient.id;

  const files = await unzip(await archive('responsible', first, other));
  assert.deepEqual(Object.keys(files).sort(), ['0001.pdf', '0002.pdf', 'pasientliste.csv']);
  const list = files['pasientliste.csv'].toString('utf8');
  assert.ok(list.startsWith('\uFEFF') && list.includes('"14.03.2008"') && list.includes(`"'=Ola ""Test"""`), list);
  const texts = await Promise.all([textOf(files['0001.pdf']), textOf(files['0002.pdf'])]);
  const journal = texts.find((text) => text.includes('Nora'));
  for (const expected of ['Vred ankelen', 'Epikrise', 'Ikke vis til andre', 'overføring til arkiv']) assert.ok(journal.includes(expected), expected);
  assert.ok(files['0001.pdf'].includes('<pdfaid:part>2</pdfaid:part>'));
  assert.ok(files['0001.pdf'].includes('/OutputIntents'));

  assert.equal((await as('author', 'GET', `${team('author')}/archive?patients=${first}`)).body.code, 'NOT_RESPONSIBLE');
  assert.equal((await as('author', 'GET', `${team('author')}/handovers`)).body.code, 'NOT_RESPONSIBLE');
  assert.equal((await archive('outsider', first)).status, 404);
  assert.equal(await models.AuditLog.countDocuments({ action: 'ARCHIVE_EXPORTED', 'details.patients': first }), 1);
});

test('a journal is only deleted after handover when the archive file has everything', async () => {
  const { file } = await note('author');
  const { path } = await models.File.findById(file.id);
  await as('author', 'POST', `/journal/patients/${patientId}/items`, { type: 'CAVE', name: 'Penicillin' });

  assert.equal((await remove('author')).body.code, 'NOT_RESPONSIBLE');
  assert.equal((await remove('outsider')).status, 404);
  assert.equal((await remove('responsible', { recipient: '' })).body.code, 'RECIPIENT_MISSING');
  assert.equal((await remove('responsible', { reason: ' ' })).body.code, 'REASON_MISSING');
  assert.equal((await remove('responsible', { confirmed: false })).status, 400);
  assert.equal((await remove('responsible')).body.code, 'NOT_ARCHIVED');
  assert.equal((await remove('responsible', { ground: 'EMPTY' })).body.code, 'JOURNAL_NOT_EMPTY');

  await unzip(await archive('responsible', patientId));
  const late = await note('colleague');
  assert.equal((await remove('responsible')).body.code, 'NOT_ARCHIVED', 'something was added after the file was made');
  await unzip(await archive('responsible', patientId));
  const started = await draft('colleague');
  const refused = (await remove('responsible')).body;
  assert.deepEqual([refused.code, refused.doctors], ['JOURNAL_HAS_DRAFTS', ['Dr colleague']]);
  assert.equal((await remove('responsible', { discardDrafts: true })).status, 204);

  assert.equal((await as('author', 'GET', `/journal/patients/${patientId}`)).status, 404);
  for (const name of ['Note', 'File', 'Item', 'Draft', 'Block']) {
    assert.equal(await models[name].countDocuments({ patient: patientId }), 0, name);
  }
  assert.equal(await models.Patient.countDocuments({ _id: patientId }), 0);
  assert.equal(await storage.has(path), false);
  assert.ok(late.id && started.id);

  // A patient who asks can be told where the journal is
  const [handover] = (await as('responsible', 'GET', `${team('responsible')}/handovers`)).body.handovers;
  assert.deepEqual([handover.recipient, handover.birthDate, handover.byName], ['Norsk helsearkiv', '2008-03-14', 'Dr responsible']);
  assert.ok(handover.name.startsWith('Nora'));
  assert.deepEqual((await as('outsider', 'GET', `${team('outsider')}/handovers`)).body.handovers, []);
  const stored = JSON.stringify([await models.Deletion.find().lean(), await models.AuditLog.find({ action: 'PATIENT_DELETED' }).lean()]);
  for (const secret of ['Nora', 'helsearkiv', 'lagt ned']) assert.ok(!stored.includes(secret), secret);
  const { missingNotes } = await import('../src/services/deletions.js');
  assert.deepEqual(await missingNotes(), []);
});

test('an empty journal can be deleted by the one who registered it', async () => {
  const grounds = async (name) => (await as(name, 'GET', `/journal/patients/${patientId}`)).body.canDeletePatient;
  assert.deepEqual([await grounds('author'), await grounds('colleague'), await grounds('responsible')], [['EMPTY'], [], ['EMPTY', 'HANDED_OVER']]);
  const empty = { ground: 'EMPTY', recipient: '', reason: 'Registrert to ganger' };
  assert.equal((await remove('colleague', empty)).body.code, 'NOT_ALLOWED');

  const { item } = (await as('author', 'POST', `/journal/patients/${patientId}/items`, { type: 'CAVE', name: 'Feil person' })).body;
  assert.deepEqual(await grounds('author'), []);
  assert.equal((await remove('author', empty)).body.code, 'JOURNAL_NOT_EMPTY');
  await as('author', 'POST', '/journal/deletions', { kind: 'ITEM', id: item.id, ground: 'WRONG_PERSON', requestedBy: 'DOCTOR', reason: 'Feil', confirmed: true });

  await draft('colleague');
  assert.equal((await remove('author', { ...empty, discardDrafts: true })).body.code, 'JOURNAL_HAS_DRAFTS', 'not somebody else’s draft');
  await models.Draft.deleteMany({ patient: patientId });
  assert.equal((await remove('author', empty)).status, 204);
  const deletion = await models.Deletion.findOne({ patient: patientId, kind: 'PATIENT' }).lean();
  assert.equal(deletion.person, undefined, 'no name is kept when nothing was handed over');
});

test('an older backup does not bring a deleted patient back', async () => {
  const { file } = await note('author');
  const { path } = await models.File.findById(file.id);
  const old = await backup.backUp({ from: storage, target });
  await unzip(await archive('responsible', patientId));
  assert.equal((await remove('responsible')).status, 204);
  await backup.backUp({ from: storage, target });

  await Promise.all(Object.values(models).map((model) => model.collection.deleteMany({})));
  await backup.restore({ name: old.name, from: target, target: storage });
  assert.equal(await models.Patient.countDocuments({ _id: patientId }), 0);
  assert.equal(await models.Note.countDocuments({ patient: patientId }), 0);
  assert.equal(await models.File.countDocuments({ patient: patientId }), 0);
  assert.equal((await backup.checkData({ storage })).ok, true);

  const later = new Date(Date.now() + 36 * 24 * 3600000);
  assert.equal(await target.has(`files/${path}`), true);
  await backup.backUp({ from: storage, target, now: later });
  assert.equal(await target.has(`files/${path}`), false, 'the copy is gone after 35 days');
});
