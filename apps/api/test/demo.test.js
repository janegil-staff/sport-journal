// apps/api/test/demo.test.js
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApi } from './helpers.js';

let api;
let models;
let demo;
const names = ['Access', 'AuditLog', 'Draft', 'Federation', 'File', 'Item', 'Note', 'Patient', 'Session', 'User'];
const people = {};
const as = (name, method, path, body) => api.call(method, path, { token: people[name].token, body });
const now = () => new Date().toISOString();

before(async () => {
  api = await startApi('demo');
  models = Object.assign({}, ...(await Promise.all(names.map((name) => import(`../src/models/${name}.js`)))));
  demo = await import('../scripts/demo.js');
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await models.Federation.create({ name: demo.FEDERATION });
  for (const [name, email] of [['demo', 'lege@demo.no'], ['real', 'real@test.no']]) {
    const user = await models.User.create({
      name, email, role: 'doctor', federations: [federation._id], hprNumber: '1234567', active: true,
    });
    const access = await models.Access.create({
      user: user._id, federation: federation._id, team: 'U20', event: 'EM', from: todayInOslo(), to: todayInOslo(),
      rights: ['READ', 'WRITE', 'SIGN', 'ATTACH'], grantedBy: user._id,
    });
    people[name] = { access, token: await api.tokenFor(user) };
  }
});

after(() => api?.stop());

test('only what belongs to the demo users is deleted', async () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%EOF');
  for (const name of ['demo', 'real']) {
    const body = { accessId: people[name].access.id, name: `Patient of ${name}`, birthDate: '2008-03-14' };
    const { id } = (await as(name, 'POST', '/patients', body)).body.patient;
    people[name].patient = id;
    await as(name, 'POST', `/journal/patients/${id}/items`, { type: 'CAVE', name: 'x' });
    await as(name, 'POST', `/journal/patients/${id}/files`, { data: pdf.toString('base64') });
    const { draft } = (await as(name, 'POST', `/journal/patients/${id}/drafts`, { content: { history: 'x' }, consultationAt: now() })).body;
    await as(name, 'POST', `/journal/drafts/${draft.id}/sign`, { version: draft.version });
  }
  // The demo doctor also leaves a draft in the other doctor's patient
  await as('demo', 'POST', `/journal/patients/${people.real.patient}/drafts`, { content: { history: 'x' }, consultationAt: now() });
  const logged = await models.AuditLog.countDocuments();

  const found = await demo.findDemo();
  assert.deepEqual(await demo.countDemo(found), {
    users: 1, accesses: 1, patients: 1, items: 1, notes: 1, drafts: 1, files: 1, notesByOthers: 0,
  });
  await demo.deleteDemo(found);

  for (const name of ['Access', 'File', 'Item', 'Note', 'Patient', 'Session', 'User']) {
    assert.equal(await models[name].countDocuments(), 1, name);
  }
  assert.equal(await models.Draft.countDocuments(), 0);
  assert.equal(await models.AuditLog.countDocuments(), logged);
  assert.equal((await as('real', 'GET', `/journal/patients/${people.real.patient}`)).body.notes.length, 1);
  assert.equal((await as('demo', 'GET', '/auth/me')).status, 401);
});
