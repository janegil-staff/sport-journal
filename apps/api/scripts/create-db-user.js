// apps/api/scripts/create-db-user.js
// Creates the database user the API should use in production. It can add to and read
// the access log and signed notes, but MongoDB refuses if it tries to change or delete them.
// Run once with an administrator connection, and again when a step adds collections:
//   MONGODB_ADMIN_URI="mongodb://..." DB_NAME=sportjournal DB_USER=sportjournal_api DB_PASSWORD=... \
//     npm run create-db-user --workspace api
import mongoose from 'mongoose';

const { MONGODB_ADMIN_URI, DB_NAME = 'sportjournal', DB_USER = 'sportjournal_api', DB_PASSWORD } = process.env;
if (!MONGODB_ADMIN_URI || !DB_PASSWORD) throw new Error('Set MONGODB_ADMIN_URI and DB_PASSWORD');

const collections = ['federations', 'users', 'accesses', 'challenges', 'sessions', 'patients', 'drafts', 'items', 'files'];
// Can be read and added to, but never changed or deleted
const appendOnly = ['auditlogs', 'notes'];
const setup = ['createCollection', 'createIndex', 'listIndexes'];

const privileges = [
  { resource: { db: DB_NAME, collection: '' }, actions: ['listCollections'] },
  ...appendOnly.map((collection) => ({
    resource: { db: DB_NAME, collection },
    actions: ['find', 'insert', ...setup],
  })),
  ...collections.map((collection) => ({
    resource: { db: DB_NAME, collection },
    actions: ['find', 'insert', 'update', 'remove', ...setup],
  })),
];

const connection = await mongoose.createConnection(MONGODB_ADMIN_URI).asPromise();
const db = connection.useDb(DB_NAME).db;
const role = 'sportjournalApi';

const { roles } = await db.command({ rolesInfo: role });
await db.command({ [roles.length ? 'updateRole' : 'createRole']: role, privileges, roles: [] });
const { users } = await db.command({ usersInfo: DB_USER });
await db.command({ [users.length ? 'updateUser' : 'createUser']: DB_USER, pwd: DB_PASSWORD, roles: [role] });

console.log(`Ready: user ${DB_USER} on database ${DB_NAME}`);
await connection.close();
