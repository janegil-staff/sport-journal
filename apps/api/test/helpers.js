// apps/api/test/helpers.js
// Starts the API against a separate test database
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testDatabase } from './database.js';

export async function startApi(database) {
  const uri = testDatabase(database);
  process.env.MONGODB_URI = uri;
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
  process.env.AUDIT_KEY = randomBytes(32).toString('base64');
  process.env.FILES_FOLDER = await mkdtemp(join(tmpdir(), 'sportjournal-test-'));

  const { default: mongoose } = await import('mongoose');
  const { app } = await import('../src/app.js');
  const { connect, disconnect } = await import('../src/db.js');
  const { createToken, hashToken } = await import('../src/lib/crypto.js');
  const { Session } = await import('../src/models/Session.js');

  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await connect(uri);
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

  const server = await new Promise((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    async call(method, path, { token, body } = {}) {
      const response = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    },
    raw: (path, token) => fetch(base + path, { headers: { Authorization: `Bearer ${token}` } }),
    send: (path, headers) =>
      fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' }),
    // Signs in directly. The real sign-in is tested in api.test.js.
    async tokenFor(user) {
      const token = createToken();
      await Session.create({
        user: user._id,
        tokenHash: hashToken(token),
        lastActiveAt: new Date(),
        expiresAt: new Date(Date.now() + 3600000),
      });
      return token;
    },
    async stop() {
      server.close();
      await mongoose.connection.dropDatabase();
      await disconnect();
      await rm(process.env.FILES_FOLDER, { recursive: true, force: true });
    },
  };
}
