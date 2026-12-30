// apps/api/test/backup.test.js
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { startApi } from './helpers.js';

let api;
let mongoose;
let backup;
let from;
let target;
let folder;
let doctor;
let patient;
let access;
const DAY = 24 * 60 * 60 * 1000;
const as = (method, path, body) => api.call(method, path, { token: doctor.token, body });
const pdf = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>endobj
trailer<</Root 1 0 R/Size 4>>
%%EOF`);

async function everything() {
  const all = {};
  for (const model of Object.values(mongoose.models)) {
    if (!['Session', 'Challenge', 'PasskeyChallenge'].includes(model.modelName)) {
      all[model.modelName] = await model.collection.find({}, { promoteValues: false }).sort({ _id: 1 }).toArray();
    }
  }
  return JSON.stringify(all);
}
// Goes around the models, which refuse to delete notes and log entries
const emptyDatabase = () => Promise.all(Object.values(mongoose.models).map((model) => model.collection.deleteMany({})));

before(async () => {
  api = await startApi('backup');
  ({ default: mongoose } = await import('mongoose'));
  backup = await import('../src/services/backup.js');
  const { folderStorage, storage } = await import('../src/services/storage.js');
  const { todayInOslo } = await import('../src/lib/dates.js');
  const { Access, Federation, User } = mongoose.models;
  from = storage;
  folder = await mkdtemp(join(tmpdir(), 'sportjournal-backup-'));
  target = folderStorage(folder);

  const federation = await Federation.create({ name: 'Volley' });
  const user = await User.create({ name: 'Doctor', email: 'd@test.no', role: 'doctor', federations: [federation._id], hprNumber: '1234567', active: true });
  access = await Access.create({
    user: user._id, federation: federation._id, team: 'U20', event: 'EM', from: todayInOslo(), to: todayInOslo(),
    rights: ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT'], grantedBy: user._id,
  });
  doctor = { user, token: await api.tokenFor(user) };
  patient = (await as('POST', '/patients', { accessId: access.id, name: 'Nora Prøvesen', birthDate: '2008-03-14' })).body.patient;
  const body = { content: { history: 'Vred ankelen' }, consultationAt: new Date().toISOString() };
  const { draft } = (await as('POST', `/journal/patients/${patient.id}/drafts`, body)).body;
  await as('POST', `/journal/patients/${patient.id}/files`, { data: pdf.toString('base64'), caption: 'Epikrise', draftId: draft.id });
  assert.equal((await as('POST', `/journal/drafts/${draft.id}/sign`, { version: draft.version })).status, 201);
});

after(async () => {
  await api?.stop();
  if (folder) await rm(folder, { recursive: true, force: true });
});

test('a restore brings back everything, and the log and notes are intact', async () => {
  const original = await everything();
  const saved = await backup.backUp({ from, target });
  assert.deepEqual([saved.counts.Note, saved.counts.File, saved.copied, saved.damaged.length], [1, 1, 1, 0]);
  assert.ok(!(await readFile(join(folder, saved.name))).includes('Nora'), 'encrypted');
  assert.equal((await backup.backUp({ from, target })).copied, 0, 'files are copied once');

  await assert.rejects(backup.restore({ from: target, target: from }), /not empty/);
  assert.equal(await everything(), original, 'untouched');

  await emptyDatabase();
  await rm(process.env.FILES_FOLDER, { recursive: true });
  const restored = await backup.restore({ from: target, target: from });
  assert.equal(restored.copied, 1);
  assert.equal(await everything(), original);
  assert.equal((await backup.checkData({ storage: from })).ok, true);

  // The API works on the restored data, and the log continues from where it was
  doctor.token = await api.tokenFor(doctor.user);
  const journal = (await as('GET', `/journal/patients/${patient.id}`)).body;
  assert.equal(journal.notes[0].intact, true);
  assert.equal((await backup.checkData({ storage: from })).log.ok, true);
});

test('a changed or renamed backup is refused', async () => {
  const { name } = await backup.backUp({ from, target });
  const path = join(folder, name);
  const bytes = await readFile(path);
  await emptyDatabase();

  await writeFile(join(folder, 'db/other.backup'), bytes);
  await assert.rejects(backup.restore({ name: 'db/other.backup', from: target, target: from }));
  const changed = Buffer.from(bytes);
  changed[changed.length - 1] ^= 1;
  await writeFile(path, changed);
  await assert.rejects(backup.restore({ name, from: target, target: from }));
  assert.equal(await mongoose.models.User.countDocuments(), 0, 'nothing is written');

  await writeFile(path, bytes);
  await backup.restore({ name, from: target, target: from });
});

test('a damaged file is reported, and the database is still saved', async () => {
  const file = await mongoose.models.File.findOne();
  const good = await from.load(file.path);
  await target.remove(`files/${file.path}`);
  await from.save(file.path, Buffer.from('damaged beyond repair, sorry about that'));
  const result = await backup.backUp({ from, target });
  assert.deepEqual(result.damaged, [file.id]);
  assert.ok(await target.has(result.name));
  assert.deepEqual((await backup.checkData({ storage: from })).files, [file.id]);
  await from.save(file.path, good);
});

test('old backups are removed, but never the newest ones', async () => {
  const before = JSON.parse(await target.load('db/index.json'));
  for (let i = 0; i < 8; i += 1) await backup.backUp({ from, target, now: new Date(Date.now() + (100 + i) * DAY) });
  for (const { name } of before) assert.equal(await target.has(name), false);
  const kept = JSON.parse(await target.load('db/index.json'));
  assert.equal(kept.length, 8);
  for (const { name } of kept) assert.ok(await target.has(name));
});
