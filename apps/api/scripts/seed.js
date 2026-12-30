// apps/api/scripts/seed.js
// Creates the fictional demo users. Run again to reset them.
import { randomBytes } from 'node:crypto';
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { encrypt, hashPassword } from '../src/lib/crypto.js';
import { todayInOslo } from '../src/lib/dates.js';
import { completeIdNumber } from '../src/lib/idNumber.js';
import { createSecret } from '../src/lib/totp.js';
import { Access } from '../src/models/Access.js';
import { Federation } from '../src/models/Federation.js';
import { File } from '../src/models/File.js';
import { Draft } from '../src/models/Draft.js';
import { Item } from '../src/models/Item.js';
import { Note } from '../src/models/Note.js';
import { Patient } from '../src/models/Patient.js';
import { User } from '../src/models/User.js';
import { buildNote, encryptJson } from '../src/services/journal.js';
import { idNumberFields, nameKey } from '../src/services/patients.js';
import { storage } from '../src/services/storage.js';

if (process.env.NODE_ENV === 'production' && !config.testServer) throw new Error('Never seed production');

await connect(config.mongoUri);

const emails = ['lege@demo.no', 'admin@demo.no'];
const old = await User.find({ email: { $in: emails } });
await Access.deleteMany({ user: { $in: old.map((user) => user._id) } });
const oldPatients = await Patient.find({ createdBy: { $in: old.map((user) => user._id) } }).distinct('_id');
await Draft.deleteMany({ patient: { $in: oldPatients } });
await Item.deleteMany({ patient: { $in: oldPatients } });
for (const file of await File.find({ patient: { $in: oldPatients } })) await storage.remove(file.path);
await File.deleteMany({ patient: { $in: oldPatients } });
// Goes around the model, which refuses to delete signed notes
await Note.collection.deleteMany({ patient: { $in: oldPatients } });
await Patient.deleteMany({ createdBy: { $in: old.map((user) => user._id) } });
await User.deleteMany({ email: { $in: emails } });

const name = 'Norges Volleyballforbund';
const federation = (await Federation.findOne({ name })) ?? (await Federation.create({ name }));
// Online, the password must not be one that is written down in the code
const password = config.testServer ? randomBytes(9).toString('base64url') : 'demo1234';
const passwordHash = await hashPassword(password);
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
const access = await Access.create({
  user: doctor._id,
  federation: federation._id,
  team: 'U20-landslaget',
  event: 'EM-kvalifisering 2027',
  from: todayInOslo(),
  to: todayInOslo(new Date(Date.now() + 21 * 24 * 60 * 60 * 1000)),
  rights: ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT'],
  grantedBy: admin._id,
});

// Made-up patients. 80 is added to the month, as in Skatteetaten's synthetic test numbers.
const people = [
  { name: 'Nora Prøvesen', birthDate: '2008-03-14', digits: '148308', team: 'U20-landslaget', club: 'Testby VBK' },
  { name: 'Emil Testmann', birthDate: '2007-11-02', digits: '029107', team: 'U20-landslaget', club: 'Eksempel IL' },
  { name: 'Sara Fiktiv', birthDate: '2009-06-21', digits: '218609', team: 'U20-landslaget', club: 'Testby VBK' },
  // Another team: the demo doctor must not see her
  { name: 'Ida Annenlag', birthDate: '2002-01-30', digits: '308102', team: 'A-landslaget kvinner', club: 'Eksempel IL' },
];
for (const { digits, team, ...person } of people) {
  let idNumber = null;
  for (let individual = 500; !idNumber; individual += 1) idNumber = completeIdNumber(`${digits}${individual}`);
  const patient = await Patient.create({
    ...person,
    ...idNumberFields(idNumber),
    nameKey: nameKey(person.name),
    federation: federation._id,
    teams: [team],
    guardian: { name: 'Forelder Eksempel', relation: 'Forelder', phone: '+47 00 00 00 00' },
    createdBy: doctor._id,
  });
  if (person.name !== 'Nora Prøvesen') continue;

  const added = { patient: patient._id, federation: federation._id, addedBy: doctor._id, addedByName: doctor.name };
  await Item.create({ ...added, type: 'CAVE', content: encryptJson({ name: 'Penicillin', details: 'Utslett' }) });
  await Item.create({ ...added, type: 'MEDICATION', content: encryptJson({ name: 'Ibuprofen', details: '400 mg ved behov' }) });
  await buildNote({
    patient,
    access: await access.populate('federation', 'name'),
    author: doctor,
    consultationAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    content: {
      history: 'Vred høyre ankel på trening i går. Kunne gå selv etterpå.',
      findings: 'Lett hevelse lateralt. Stabil. Ikke ømhet over knokkel.',
      assessment: 'Lett overtråkk uten mistanke om brudd.',
      plan: 'Avlastning to dager, deretter gradvis opptrening. Ny vurdering ved behov.',
      diagnosis: 'Forstuing av ankel',
      diagnosisCode: 'L77',
    },
  }).save();
}

console.log(`
Demo users ready, password ${password}

  lege@demo.no    authenticator key ${secrets.lege}
  admin@demo.no   authenticator key ${secrets.admin}

${config.testServer ? 'Add the keys to an authenticator app.' : 'Add the keys to an authenticator app, or get a code with:\n  npm run code lege@demo.no'}
`);
await disconnect();
