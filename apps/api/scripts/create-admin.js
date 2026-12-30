// apps/api/scripts/create-admin.js
// Creates a federation administrator and prints a one-time invite token.
// Usage: npm run create-admin --workspace api -- "Full Name" name@example.no "Federation"
import { z } from 'zod';
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { createToken, hashToken } from '../src/lib/crypto.js';
import * as v from '../src/lib/validate.js';
import { Federation } from '../src/models/Federation.js';
import { User } from '../src/models/User.js';
import { writeLog } from '../src/services/audit.js';

const [name, email, federationName] = v.parse(z.tuple([v.text, v.email, v.text]), process.argv.slice(2));

await connect(config.mongoUri);
if (await User.exists({ email })) throw new Error('The email is already in use');

const federation =
  (await Federation.findOne({ name: federationName })) ?? (await Federation.create({ name: federationName }));
const inviteToken = createToken();
const admin = new User({
  name,
  email,
  role: 'admin',
  federations: [federation._id],
  inviteHash: hashToken(inviteToken),
  inviteExpiresAt: new Date(Date.now() + config.inviteMs),
});
await writeLog({
  action: 'ADMIN_CREATED',
  federation: federation._id,
  details: { user: admin._id, name, via: 'script' },
});
await admin.save();
console.log(`Invite token, valid for 72 hours:\n${inviteToken}`);
await disconnect();
