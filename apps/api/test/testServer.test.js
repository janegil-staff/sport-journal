// apps/api/test/testServer.test.js
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApi } from './helpers.js';

process.env.TEST_SERVER = '1';
process.env.CLIENT_IP_HEADER = 'do-connecting-ip';

let api;
let token;
let accessId;
let completeIdNumber;

function idNumber(sixDigits) {
  for (let individual = 500; ; individual += 1) {
    const number = completeIdNumber(`${sixDigits}${individual}`);
    if (number) return number;
  }
}

before(async () => {
  api = await startApi('testserver');
  ({ completeIdNumber } = await import('../src/lib/idNumber.js'));
  const { Access } = await import('../src/models/Access.js');
  const { Federation } = await import('../src/models/Federation.js');
  const { User } = await import('../src/models/User.js');
  const { todayInOslo } = await import('../src/lib/dates.js');
  const federation = await Federation.create({ name: 'Volley' });
  const user = await User.create({ name: 'Dr', email: 'dr@test.no', role: 'doctor', federations: [federation._id], active: true });
  const access = await Access.create({
    user: user._id,
    federation: federation._id,
    team: 'U20',
    event: 'EM',
    from: todayInOslo(),
    to: todayInOslo(),
    rights: ['READ', 'WRITE'],
    grantedBy: user._id,
  });
  accessId = access.id;
  token = await api.tokenFor(user);
});

after(() => api?.stop());

test('the test server only takes made-up numbers', async () => {
  const register = (number) =>
    api.call('POST', '/patients', { token, body: { accessId, name: 'Test', birthDate: '2008-03-14', idNumber: number } });
  assert.equal((await register(idNumber('140308'))).body.code, 'ONLY_TEST_NUMBERS');
  assert.equal((await register(idNumber('540308'))).body.code, 'ONLY_TEST_NUMBERS'); // D-nummer
  assert.equal((await register(idNumber('148308'))).status, 201);
  assert.equal((await api.call('GET', '/auth/me', { token })).body.user.testServer, true);
});

test('sign-in limits follow the address from the hosting provider', async () => {
  const remaining = async (address) => {
    const response = await api.send('/auth/login', { 'do-connecting-ip': address });
    return Number(response.headers.get('ratelimit-remaining'));
  };
  const first = await remaining('203.0.113.1');
  assert.equal(await remaining('203.0.113.1'), first - 1);
  assert.equal(await remaining('203.0.113.2'), first);
});
