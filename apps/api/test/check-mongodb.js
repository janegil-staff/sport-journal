// apps/api/test/check-mongodb.js
// Runs before the tests, so a missing MongoDB gives one clear message instead of many errors.
import mongoose from 'mongoose';
import { testDatabase } from './database.js';

const stop = (...lines) => {
  console.error(['', ...lines, ''].join('\n'));
  process.exit(1);
};

const uri = testDatabase('check');
const { hostname } = new URL(uri);
const local = ['127.0.0.1', 'localhost'].includes(hostname);
if (!local && process.env.TEST_ONLINE !== '1') {
  stop('TEST_MONGODB_URI is not on this computer. To test on the server in apps/api/.env, use:', '  npm run test:online');
}
try {
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: local ? 3000 : 15_000 }).asPromise();
  // Finds out now if the user isn't allowed to make and delete test databases
  await connection.collection('check').insertOne({ at: new Date() });
  await connection.dropDatabase();
  await connection.close();
} catch (error) {
  if (local) {
    stop(
      'The tests need MongoDB on this computer, and it did not answer. Either start it:',
      '  brew services start mongodb-community',
      'or use the test server in apps/api/.env:',
      '  npm run test:online'
    );
  }
  stop(
    `Could not use ${hostname}: ${error.codeName ?? error.name}`,
    'Check that your IP address is allowed there (trusted sources), that MONGODB_URI in apps/api/.env is right,',
    'and that the user may create and delete databases.'
  );
}
