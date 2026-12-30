// apps/api/test/files.test.js
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { startApi } from './helpers.js';

let api;
let File;
let patientId;
let photo;
const people = {};
const pdf = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>endobj
4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj
trailer<</Root 1 0 R/Size 5>>
%%EOF`);

const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const upload = (name, bytes, more = {}) =>
  as(name, 'POST', `/journal/patients/${patientId}/files`, { data: bytes.toString('base64'), ...more });
async function newDraft() {
  const body = { content: { history: 'x' }, consultationAt: new Date().toISOString() };
  return (await as('author', 'POST', `/journal/patients/${patientId}/drafts`, body)).body.draft;
}
const stored = async () => {
  const entries = await readdir(process.env.FILES_FOLDER, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
};

before(async () => {
  api = await startApi('files');
  ({ File } = await import('../src/models/File.js'));
  const { Access } = await import('../src/models/Access.js');
  const { Federation } = await import('../src/models/Federation.js');
  const { User } = await import('../src/models/User.js');
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await Federation.create({ name: 'Volley' });

  for (const [name, options] of Object.entries({
    author: {},
    colleague: {},
    other: { team: 'Senior' },
    writer: { rights: ['READ', 'WRITE'] },
  })) {
    const user = await User.create({
      name,
      email: `${name}@test.no`,
      role: 'doctor',
      federations: [federation._id],
      hprNumber: '1234567',
      active: true,
    });
    const access = await Access.create({
      user: user._id,
      federation: federation._id,
      team: 'U20',
      event: 'EM',
      from: todayInOslo(),
      to: todayInOslo(),
      rights: ['READ', 'WRITE', 'SIGN', 'ATTACH'],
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

  photo = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#cc8866' } })
    .withExif({ IFD0: { Copyright: 'SECRET-PLACE' }, IFD3: { GPSLatitudeRef: 'N' } })
    .jpeg()
    .toBuffer();
});

after(() => api?.stop());

test('a photo is cleaned, encrypted and shown to the team only', async () => {
  assert.ok(photo.includes('SECRET-PLACE'));
  const added = await upload('author', photo, { name: 'IMG_1.jpg', caption: 'Høyre ankel' });
  assert.equal(added.status, 201);
  const { file } = added.body;
  assert.equal(file.caption, 'Høyre ankel');
  assert.equal(file.addedByName, 'author');

  const page = await as('colleague', 'GET', `/journal/files/${file.id}/pages/1`);
  assert.equal(page.body.width, 400);
  const shown = Buffer.from(page.body.image, 'base64');
  assert.ok(!shown.includes('SECRET-PLACE'));
  assert.equal((await sharp(shown).metadata()).exif, undefined);

  const [path] = await stored();
  await assert.rejects(sharp(await readFile(path)).metadata());
  assert.ok(!JSON.stringify(await File.find().lean()).includes('ankel'));

  for (const request of [`/journal/files/${file.id}`, `/journal/files/${file.id}/pages/1`]) {
    assert.equal((await as('other', 'GET', request)).status, 404);
  }
  assert.equal((await as('author', 'GET', `/journal/patients/${patientId}`)).body.files.length, 1);
  assert.equal((await as('author', 'DELETE', `/journal/files/${file.id}`)).status, 403);
  assert.equal((await as('writer', 'DELETE', `/journal/files/${file.id}`)).status, 403);
});

test('a PDF is shown page by page', async () => {
  const { file } = (await upload('author', pdf, { name: 'epikrise.pdf' })).body;
  assert.equal(file.kind, 'PDF');
  assert.equal(file.pages, 2);
  const first = (await as('author', 'GET', `/journal/files/${file.id}/pages/1`)).body;
  const second = (await as('author', 'GET', `/journal/files/${file.id}/pages/2`)).body;
  assert.ok(first.height > first.width);
  assert.ok(second.width > second.height);
  assert.equal((await sharp(Buffer.from(second.image, 'base64')).metadata()).format, 'jpeg');
  assert.equal((await as('author', 'GET', `/journal/files/${file.id}/pages/3`)).status, 400);
});

test('other files, large files and missing rights are refused', async () => {
  const count = await File.countDocuments();
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
  for (const bytes of [Buffer.from('hello'), Buffer.from('%PDF-1.4 broken'), svg]) {
    assert.equal((await upload('author', bytes)).body.code, 'INVALID_FILE');
  }
  assert.equal((await upload('author', Buffer.alloc(16 * 1024 * 1024))).body.code, 'FILE_TOO_LARGE');
  assert.equal((await upload('author', Buffer.alloc(30 * 1024 * 1024))).body.code, 'FILE_TOO_LARGE');
  assert.equal((await upload('writer', photo)).body.code, 'NO_ACCESS');
  assert.equal((await upload('other', photo)).status, 404);
  assert.equal(await File.countDocuments(), count);
});

test('files in a draft are private until the note is signed', async () => {
  const draft = await newDraft();
  assert.equal((await upload('colleague', photo, { draftId: draft.id })).status, 404);
  const kept = (await upload('author', photo, { draftId: draft.id, caption: 'Beholdes' })).body.file;
  const removed = (await upload('author', photo, { draftId: draft.id })).body.file;

  assert.equal((await as('colleague', 'GET', `/journal/files/${kept.id}/pages/1`)).status, 404);
  const before = (await as('colleague', 'GET', `/journal/patients/${patientId}`)).body.files;
  assert.ok(!before.some(({ id }) => id === kept.id));

  const files = (await stored()).length;
  assert.equal((await as('author', 'DELETE', `/journal/files/${removed.id}`)).status, 204);
  assert.equal((await stored()).length, files - 1);
  assert.equal((await as('author', 'GET', `/journal/drafts/${draft.id}/files`)).body.files.length, 1);

  await as('author', 'POST', `/journal/drafts/${draft.id}/sign`, { version: draft.version });
  const shown = (await as('colleague', 'GET', `/journal/notes/${draft.id}`)).body;
  assert.equal(shown.note.files[0].caption, 'Beholdes');
  assert.equal(shown.note.intact, true);
  assert.equal((await as('colleague', 'GET', `/journal/files/${kept.id}/pages/1`)).status, 200);
  assert.equal((await as('author', 'DELETE', `/journal/files/${kept.id}`)).status, 403);

  const correction = { content: { history: 'y' }, consultationAt: new Date().toISOString(), reason: 'Feil' };
  await as('author', 'POST', `/journal/notes/${draft.id}/corrections`, correction);
  const corrected = (await as('author', 'GET', `/journal/notes/${draft.id}`)).body;
  assert.equal(corrected.note.version, 2);
  assert.equal(corrected.note.files.length, 1);
  assert.equal(corrected.note.intact, true);

  // A file that disappears from a signed note is noticed
  await File.deleteOne({ _id: kept.id });
  assert.equal((await as('author', 'GET', `/journal/notes/${draft.id}`)).body.note.intact, false);
});

test('deleting a draft deletes its files', async () => {
  const draft = await newDraft();
  const files = (await stored()).length;
  const { file } = (await upload('author', photo, { draftId: draft.id })).body;
  assert.equal((await as('author', 'DELETE', `/journal/drafts/${draft.id}`)).status, 204);
  assert.equal((await stored()).length, files);
  assert.equal((await as('author', 'GET', `/journal/files/${file.id}`)).status, 404);
});

test('files that are changed or swapped in storage are not shown', async () => {
  const one = await File.findById((await upload('author', photo)).body.file.id);
  const two = await File.findById((await upload('author', pdf)).body.file.id);
  const path = (file) => join(process.env.FILES_FOLDER, file.path);
  await writeFile(path(one), await readFile(path(two)));
  assert.equal((await as('author', 'GET', `/journal/files/${one.id}/pages/1`)).status, 500);
});
