// apps/api/test/export.test.js
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';
import { startApi } from './helpers.js';

let api;
let File;
let Access;
let patientId;
const people = {};
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const now = () => new Date().toISOString();

async function pdfOf(name, path) {
  const response = await api.raw(path, people[name].token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  const task = getDocument({ data: new Uint8Array(await response.arrayBuffer()), verbosity: 0 });
  const pdf = await task.promise;
  let text = '';
  const images = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const { items } = await page.getTextContent();
    const { fnArray, argsArray } = await page.getOperatorList();
    const pageHeight = page.view[3];
    const boxes = [];
    fnArray.forEach((fn, i) => {
      if (fn !== OPS.paintImageXObject) return;
      const move = fnArray.lastIndexOf(OPS.transform, i);
      const [, , , height, , y] = argsArray[move];
      boxes.push([Math.min(y, y + height), Math.max(y, y + height)]);
    });
    // Where text stands, measured from the top like the images
    const lines = items.filter(({ str }) => str.trim()).map(({ transform }) => pageHeight - transform[5]);
    images.push({ boxes, lines });
    text += `${items.map(({ str }) => str).join(' ')}\n`;
  }
  const pages = pdf.numPages;
  await task.destroy();
  return { text: text.replace(/\s+/g, ' '), pages, images };
}

before(async () => {
  api = await startApi('export');
  ({ File } = await import('../src/models/File.js'));
  ({ Access } = await import('../src/models/Access.js'));
  const { Federation } = await import('../src/models/Federation.js');
  const { User } = await import('../src/models/User.js');
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await Federation.create({ name: 'Volleyballforbundet' });
  const all = ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT'];
  for (const [name, options] of Object.entries({
    author: {},
    reader: { rights: all.slice(0, 4) },
    other: { team: 'Senior' },
  })) {
    const user = await User.create({
      name: `Dr ${name}`,
      email: `${name}@test.no`,
      role: 'doctor',
      federations: [federation._id],
      hprNumber: '1234567',
      active: true,
    });
    const values = { user: user._id, federation: federation._id, team: 'U20', event: 'EM', from: todayInOslo(), to: todayInOslo(), rights: all, grantedBy: user._id, ...options };
    people[name] = { user, values, access: await Access.create(values), token: await api.tokenFor(user) };
  }
  const register = (name) =>
    as('author', 'POST', '/patients', { accessId: people.author.access.id, name, birthDate: '2008-03-14', phone: '90000000' });
  patientId = (await register('Łucja Øvrebø')).body.patient.id;
  await register('Annen Pasient');

  const item = (type, name) => as('author', 'POST', `/journal/patients/${patientId}/items`, { type, name });
  await item('CAVE', 'Penicillin');
  await item('CONSENT', 'Deling med fastlege');
  const { id } = (await item('RESERVATION', 'Deling med trener')).body.item;
  await as('author', 'POST', `/journal/items/${id}/end`);

  const draft = async (history) =>
    (await as('author', 'POST', `/journal/patients/${patientId}/drafts`, { content: { history }, consultationAt: now() })).body.draft;
  const signed = await draft('Første versjon');
  const photo = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#cc8866' } }).jpeg().toBuffer();
  const upload = (caption, draftId) =>
    as('author', 'POST', `/journal/patients/${patientId}/files`, { data: photo.toString('base64'), caption, draftId });
  await upload('Ankelbilde', signed.id);
  await upload('Løst bilde');
  await as('author', 'POST', `/journal/drafts/${signed.id}/sign`, { version: signed.version });
  await as('author', 'POST', `/journal/notes/${signed.id}/corrections`, {
    content: { history: `Andre versjon. ${'Lang tekst. '.repeat(700)}` },
    consultationAt: now(),
    reason: 'Skrivefeil',
  });
  await draft('Hemmelig kladd');
});

after(() => api?.stop());

test('the full journal has everything except drafts', async () => {
  const { text, pages } = await pdfOf('author', `/export/patients/${patientId}/journal?purpose=PATIENT&language=no`);
  for (const expected of [
    'Łucja Øvrebø', '14.03.2008', '90000000', 'Penicillin', 'Deling med fastlege', 'Deling med trener', 'Avsluttet',
    'Andre versjon', 'Første versjon', 'Skrivefeil', 'Dr author, HPR 1234567', 'Ankelbilde', 'Løst bilde',
    'pasienten har bedt om det', 'Volleyballforbundet',
  ]) {
    assert.ok(text.includes(expected), expected);
  }
  assert.ok(!text.includes('Hemmelig kladd'));
  assert.ok(!text.includes('ADVARSEL'));
  assert.ok(pages >= 3);
  for (let page = 1; page <= pages; page += 1) assert.ok(text.includes(`Side ${page}`));
});

test('nothing is drawn on top of a photo', async () => {
  for (const caption of ['To', 'Tre']) {
    const photo = await sharp({ create: { width: 900, height: 500, channels: 3, background: '#336699' } }).jpeg().toBuffer();
    await as('author', 'POST', `/journal/patients/${patientId}/files`, { data: photo.toString('base64'), caption });
  }
  const { images } = await pdfOf('author', `/export/patients/${patientId}/journal?purpose=PATIENT&language=no`);
  assert.equal(images.flatMap(({ boxes }) => boxes).length, 4);
  for (const { boxes, lines } of images) {
    for (const [top, bottom] of boxes) {
      assert.ok(top >= 0 && bottom <= 842, 'the photo is inside the page');
      assert.ok(!lines.some((y) => y > top + 1 && y < bottom - 1), 'no text on the photo');
      assert.equal(boxes.filter(([a, b]) => a < bottom - 1 && b > top + 1).length, 1, 'photos do not overlap');
    }
  }
});

test('a file that is gone is mentioned, not hidden', async () => {
  const [file] = await File.find({ note: null, draft: null });
  await rm(join(process.env.FILES_FOLDER, file.path));
  const { text } = await pdfOf('author', `/export/patients/${patientId}/journal?purpose=ARCHIVE&language=en`);
  assert.ok(text.includes('The file could not be opened'));
  assert.ok(text.includes('Patient journal'));
});

test('the access log shows who, when and why, for this patient only', async () => {
  await as('reader', 'POST', '/patients/search', { query: '' });
  await as('reader', 'GET', `/journal/patients/${patientId}`);
  const { text } = await pdfOf('author', `/export/patients/${patientId}/access-log?purpose=PATIENT&language=no`);
  for (const expected of ['Dr reader', 'U20, EM', 'i søk', 'Åpnet journalen', 'Eksporterte hele journalen', 'Signerte journalnotat', 'Skrev ut tilgangsloggen']) {
    assert.ok(text.includes(expected), expected);
  }
  assert.ok(!text.includes('ACTION_'));
  assert.ok(!text.includes('Annen'));
  assert.equal(text.split('Registrerte pasienten').length, 2);
});

test('export needs its own right', async () => {
  for (const kind of ['journal', 'access-log']) {
    const path = `/export/patients/${patientId}/${kind}?purpose=PATIENT`;
    assert.equal((await as('reader', 'GET', path)).body.code, 'NO_ACCESS');
    assert.equal((await as('other', 'GET', path)).status, 404);
    assert.equal((await as('author', 'GET', path.replace('PATIENT', 'x'))).status, 400);
  }
  const show = async () => (await as('reader', 'GET', `/journal/patients/${patientId}`)).body;
  assert.equal((await show()).canExport, false);
  // A second access to the same team adds its rights
  await Access.create({ ...people.reader.values, rights: ['READ', 'EXPORT'] });
  const both = await show();
  assert.equal(both.canExport, true);
  assert.equal(both.canWrite, true);
  assert.equal((await api.raw(`/export/patients/${patientId}/journal?purpose=PATIENT`, people.reader.token)).status, 200);
});

test('the emergency sheet has allergies, medicines and contacts, but nothing that is blocked', async () => {
  const team = `/export/teams/${people.author.access.id}`;
  const item = (id, type, name, medicine) => as('author', 'POST', `/journal/patients/${id}/items`, { type, name, medicine });
  const accessId = people.author.access.id;
  const { patient } = (await as('author', 'POST', '/patients', {
    accessId, name: 'Kari Nødark', birthDate: '2009-01-02',
    guardian: { name: 'Mor Nødark', relation: 'Mor', phone: '91111111' },
    regularDoctor: { name: 'Fast Lege', phone: '92222222' },
  })).body;
  await item(patient.id, 'MEDICATION', 'Ibux', { strength: '400 mg' });
  const old = (await item(patient.id, 'CAVE', 'Gammel allergi')).body.item;
  await as('author', 'POST', `/journal/items/${old.id}/end`);
  const hidden = (await as('author', 'POST', '/patients', { accessId, name: 'Ola Sperret', birthDate: '2009-01-03' })).body.patient;
  await item(hidden.id, 'CAVE', 'Hemmelig allergi');
  await as('author', 'POST', `/journal/patients/${hidden.id}/blocks`, { everyone: true, wish: 'Sa det selv' });

  const listed = (await as('author', 'GET', `${team}/patients`)).body.patients;
  assert.equal(listed.length, 4);
  const sheet = (ids) => `${team}/emergency-sheet?patients=${ids.join(',')}&language=no`;
  const { text, pages } = await pdfOf('author', sheet([patientId, patient.id, hidden.id]));
  for (const expected of [
    'Nødark', 'U20, EM', 'Łucja Øvrebø, 14.03.2008', 'CAVE og allergier: Penicillin', 'Ibux (400 mg)', 'Mor Nødark, Mor, 91111111',
    'Fast Lege, 92222222', 'Ingen registrerte. Spør pasienten.', 'Ola Sperret', 'har sperret journalen', 'Makuleres',
  ]) {
    assert.ok(text.includes(expected), expected);
  }
  // The doctor who printed it wrote the blocked allergy, and can see it in the app
  for (const secret of ['Hemmelig', 'Gammel', 'Annen Pasient', 'Første versjon']) assert.ok(!text.includes(secret), secret);
  assert.equal(pages, 1);

  const log = await pdfOf('author', `/export/patients/${patient.id}/access-log?purpose=PATIENT&language=no`);
  assert.ok(log.text.includes('Skrev ut nødark'));

  const status = async (name, path) => (await api.raw(path, people[name].token)).status;
  assert.equal(await status('author', sheet(['a'.repeat(24), patientId])), 404, 'nobody is left out silently');
  assert.equal(await status('author', sheet([])), 400);
  assert.equal(await status('other', sheet([patientId])), 403, "another doctor's access");
  assert.equal(await status('other', sheet([patientId]).replace(accessId, people.other.access.id)), 404, 'another team');
});

test('a patient is not split between two pages of the sheet', async () => {
  const accessId = people.author.access.id;
  const ids = [];
  for (let i = 10; i < 40; i += 1) {
    const { patient } = (await as('author', 'POST', '/patients', { accessId, name: `Spiller ${i}`, birthDate: '2009-01-02', phone: `900000${i}` })).body;
    ids.push(patient.id);
  }
  const { text, pages } = await pdfOf('author', `/export/teams/${accessId}/emergency-sheet?patients=${ids}&language=en`);
  assert.ok(pages > 1);
  const byPage = text.split(/Page \d+/);
  for (let i = 10; i < 40; i += 1) {
    assert.ok(byPage.some((page) => page.includes(`Spiller ${i}`) && page.includes(`900000${i}`)), `Spiller ${i}`);
  }
});

test('the access log says which note, file and information it was', async () => {
  const accessId = people.author.access.id;
  const { patient } = (await as('author', 'POST', '/patients', { accessId, name: 'Logg Testesen', birthDate: '2009-01-02' })).body;
  await as('author', 'PUT', `/patients/${patient.id}`, { version: patient.version, name: 'Logg Testesen', birthDate: '2009-01-02', club: 'Nyklubb' });
  const write = async (consultationAt) => {
    const content = { history: 'Hemmelig sykdom', place: 'Hotellet i Praha', contact: 'VIDEO' };
    const { draft } = (await as('author', 'POST', `/journal/patients/${patient.id}/drafts`, { content, consultationAt })).body;
    await as('author', 'POST', `/journal/drafts/${draft.id}/sign`, { version: draft.version });
    return draft.id;
  };
  const kept = await write('2026-03-02T09:15:00Z');
  const gone = await write('2026-04-05T10:30:00Z');
  await as('author', 'POST', `/journal/patients/${patient.id}/items`, { type: 'CAVE', name: 'Hemmelig allergi' });
  await as('reader', 'GET', `/journal/notes/${kept}`);
  await as('reader', 'GET', `/journal/patients/${patient.id}`);
  await as('author', 'POST', '/journal/deletions', { kind: 'NOTE', id: gone, ground: 'MISLEADING', requestedBy: 'PATIENT', reason: 'x', confirmed: true });

  const { text } = await pdfOf('author', `/export/patients/${patient.id}/access-log?purpose=PATIENT&language=no`);
  const opened = text.slice(text.indexOf('Åpnet journalen'));
  assert.match(opened, /Journalnotater: 02\.03\.2026, 10:15; 1 som senere er slettet/);
  assert.match(opened, /CAVE og allergier: \d{2}\.\d{2}\.\d{4}/);
  assert.match(text, /Leste journalnotat Journalnotater: 02\.03\.2026, 10:15/);
  assert.match(text, /Endret person- eller kontaktopplysninger Klubb/);
  assert.ok(!text.includes('Hemmelig'), 'never what it says');

  const journal = await pdfOf('author', `/export/patients/${patient.id}/journal?purpose=PATIENT&language=no`);
  for (const expected of ['Sted Hotellet i Praha', 'Type kontakt Video']) assert.ok(journal.text.includes(expected), expected);
});
