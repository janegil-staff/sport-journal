// apps/api/scripts/seed.js
// Creates the fictional demo users. Run again to reset them.
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { encrypt, hashPassword } from '../src/lib/crypto.js';
import { todayInOslo } from '../src/lib/dates.js';
import { createSecret } from '../src/lib/totp.js';
import { Access } from '../src/models/Access.js';
import { Federation } from '../src/models/Federation.js';
import { User } from '../src/models/User.js';

if (process.env.NODE_ENV === 'production') throw new Error('Never seed production');

await connect(config.mongoUri);

const emails = ['lege@demo.no', 'admin@demo.no'];
const old = await User.find({ email: { $in: emails } });
await Access.deleteMany({ user: { $in: old.map((user) => user._id) } });
await User.deleteMany({ email: { $in: emails } });

const name = 'Norges Volleyballforbund';
const federation = (await Federation.findOne({ name })) ?? (await Federation.create({ name }));
const passwordHash = await hashPassword('demo1234');
const secrets = { lege: createSecret(), admin: createSecret() };

const admin = await User.create({
  name: 'Per Eksempel',
  email: 'admin@demo.no',
  role: 'admin',
  federations: [federation._id],
  active: true,
  passwordHash,
  totpSecret: encrypt(secrets.admin),
});
const doctor = await User.create({
  name: 'Kari Eksempel',
  email: 'lege@demo.no',
  role: 'doctor',
  federations: [federation._id],
  active: true,
  passwordHash,
  totpSecret: encrypt(secrets.lege),
  hprNumber: '0000000',
  hprVerifiedAt: new Date(),
  hprVerifiedBy: admin._id,
});
await Access.create({
  user: doctor._id,
  federation: federation._id,
  team: 'U20-landslaget',
  event: 'EM-kvalifisering 2027',
  from: todayInOslo(),
  to: todayInOslo(new Date(Date.now() + 21 * 24 * 60 * 60 * 1000)),
  rights: ['READ', 'WRITE', 'SIGN', 'ATTACH'],
  grantedBy: admin._id,
});

console.log(`
Demo users ready, password demo1234

  lege@demo.no    authenticator key ${secrets.lege}
  admin@demo.no   authenticator key ${secrets.admin}

Add the keys to an authenticator app, or get a code with:
  npm run code lege@demo.no
`);
await disconnect();
