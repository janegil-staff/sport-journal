// apps/api/scripts/backup.js
// Runs every night in production. Sends an email to ALERT_EMAIL if something is wrong.
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { backUp } from '../src/services/backup.js';
import { mailer } from '../src/services/mail.js';
import { storage } from '../src/services/storage.js';
import { backupStorage } from './backupStorage.js';

let problem = null;
try {
  await connect(config.mongoUri);
  const { name, counts, copied, damaged, missing, removed } = await backUp({ from: storage, target: backupStorage() });
  console.log(`Saved ${name}. New files: ${copied}. Old backups removed: ${removed}.`);
  console.log(Object.entries(counts).map(([model, count]) => `${model} ${count}`).join(', '));
  const problems = [];
  if (damaged.length) problems.push(`${damaged.length} files are missing or damaged: ${damaged.join(', ')}`);
  if (missing.length) problems.push(`${missing.length} signed notes are gone without a lawful deletion: ${missing.join(', ')}`);
  if (problems.length) problem = `The database is saved, but ${problems.join('. ')}`;
} catch (error) {
  // Only the type and message of the error: never patient data
  problem = `The backup failed: ${error.name}: ${error.message}`;
}
if (mongoose.connection.readyState) await disconnect();

if (problem) {
  console.error(problem);
  if (process.env.ALERT_EMAIL) {
    await mailer
      .send({ to: process.env.ALERT_EMAIL, subject: 'SportJournal: the backup needs attention', text: problem })
      .catch((error) => console.error('Could not send the alert:', error.message));
  }
  process.exitCode = 1;
}
