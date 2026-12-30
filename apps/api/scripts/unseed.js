// apps/api/scripts/unseed.js
// Removes the demo users and everything that belongs to them.
//   npm run unseed            shows what would be deleted
//   npm run unseed -- --yes   deletes it
// In the console on the test server: node scripts/unseed.js --yes
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { Access } from '../src/models/Access.js';
import { Federation } from '../src/models/Federation.js';
import { Patient } from '../src/models/Patient.js';
import { User } from '../src/models/User.js';
import { countDemo, deleteDemo, FEDERATION, findDemo } from './demo.js';

if (process.env.NODE_ENV === 'production' && !config.testServer) throw new Error('Never run this in production');

await connect(config.mongoUri);
const host = new URL(config.mongoUri.replace(/^mongodb(\+srv)?:/, 'http:')).host;
const demo = await findDemo();

if (!demo.users.length) {
  console.log(`No demo users on ${host}. Nothing to delete.`);
} else {
  const { notesByOthers, ...counts } = await countDemo(demo);
  const confirmed = process.argv.includes('--yes');
  console.log(`\n${confirmed ? 'Deleting' : 'Would delete'} from ${host}:\n`);
  for (const [name, count] of Object.entries(counts)) console.log(`  ${String(count).padStart(5)}  ${name}`);
  if (notesByOthers) console.log(`\n  NOTE: ${notesByOthers} of the notes are written by other doctors, in demo patients.`);

  if (!confirmed) {
    console.log('\nNothing is deleted yet. To delete it:\n  npm run unseed -- --yes\n');
  } else {
    await deleteDemo(demo);
    // Only when nobody else uses it
    const federation = await Federation.findOne({ name: FEDERATION });
    if (federation) {
      const inUse =
        (await User.exists({ federations: federation._id })) ||
        (await Access.exists({ federation: federation._id })) ||
        (await Patient.exists({ federation: federation._id }));
      if (inUse) console.log(`\nKept ${FEDERATION}, because other users or patients belong to it.`);
      else await federation.deleteOne();
    }
    console.log('\nDone. The access log is kept, because it can never be deleted from.\n');
  }
}
await disconnect();
