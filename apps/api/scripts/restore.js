// apps/api/scripts/restore.js
// Restores a backup into an EMPTY database, and checks everything afterwards.
//   npm run restore -- latest
//   npm run restore -- db/2027-01-09T01-15-00-000Z.backup
//   npm run restore -- check      only checks the database that is there now
// Needs the same ENCRYPTION_KEY and AUDIT_KEY as when the backup was made.
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { checkData, restore } from '../src/services/backup.js';
import { storage } from '../src/services/storage.js';
import { backupStorage } from './backupStorage.js';

const name = process.argv[2];
if (!name) {
  console.error('Say which backup: latest, or a name such as db/2027-01-09T01-15-00-000Z.backup');
  process.exit(1);
}

await connect(config.mongoUri);
try {
  if (name !== 'check') {
    const result = await restore({ name, from: backupStorage(), target: storage });
    console.log(`Restored ${result.name}. Files copied: ${result.copied}. Deleted again: ${result.repeated}.`);
  }
  const { ok, counts, log, notes, files, missing } = await checkData({ storage });
  console.log(Object.entries(counts).map(([model, count]) => `${model} ${count}`).join(', '));
  console.log(log.ok ? `OK       The access log is unbroken (${log.count} entries)` : `PROBLEM  The access log is broken at entry ${log.brokenAt}`);
  console.log(notes.length ? `PROBLEM  Changed or unreadable notes: ${notes.join(', ')}` : 'OK       Every signed note is unchanged');
  console.log(files.length ? `PROBLEM  Missing or damaged files: ${files.join(', ')}` : 'OK       Every file can be opened');
  console.log(missing.length ? `PROBLEM  Signed notes that are gone: ${missing.join(', ')}` : 'OK       No signed note is missing');
  if (!ok) process.exitCode = 1;
} catch (error) {
  console.error(`${error.name}: ${error.message}`);
  process.exitCode = 1;
}
await disconnect();
