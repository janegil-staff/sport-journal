// apps/api/scripts/create-admin.js
// Creates a federation administrator and emails the invitation.
// Usage: npm run create-admin --workspace api -- "Full Name" name@example.no "Federation"
import { z } from 'zod';
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import * as v from '../src/lib/validate.js';
import { Federation } from '../src/models/Federation.js';
import { User } from '../src/models/User.js';
import { writeLog } from '../src/services/audit.js';
import { createInvite, sendInvite } from '../src/services/invite.js';

const [name, email, federationName] = v.parse(z.tuple([v.text, v.email, v.text]), process.argv.slice(2));

await connect(config.mongoUri);
if (await User.exists({ email })) throw new Error('The email is already in use');

const federation =
  (await Federation.findOne({ name: federationName })) ?? (await Federation.create({ name: federationName }));
const { token, setupCode, fields } = createInvite();
const admin = new User({
  name,
  email,
  role: 'admin',
  federations: [federation._id],
  ...fields,
});
await writeLog({
  action: 'ADMIN_CREATED',
  federation: federation._id,
  details: { user: admin._id, name, via: 'script' },
});
await admin.save();
const sent = await sendInvite(admin, token);
console.log(sent ? `Invitation sent to ${email}` : 'The admin was created, but the email could not be sent.');
console.log(`Setup code: ${setupCode}. Give it by phone or in person, never by email.`);
await disconnect();
