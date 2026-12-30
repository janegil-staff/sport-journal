// apps/api/src/services/backup.js
// A backup has two parts, kept in another place than the originals:
//   db/<time>.backup  the whole database, packed and encrypted
//   files/...         photos and documents, still encrypted as in the journal. Each is copied once.
//   db/deletions.json what is lawfully deleted, so an older backup can't bring it back
// Everything needs ENCRYPTION_KEY to be read, so the key must be kept somewhere else too.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { createGzip, gunzip } from 'node:zlib';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { decryptBytes } from '../lib/crypto.js';
import { AuditLog } from '../models/AuditLog.js';
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { Patient } from '../models/Patient.js';
import { verifyLog, writeLog } from './audit.js';
import { deleteContents, deletedEntries, deletePatient, missingNotes } from './deletions.js';
import { openNote } from './journal.js';

const { BSON } = mongoose.mongo;
const key = Buffer.from(hkdfSync('sha256', config.encryptionKey, '', 'backup', 32));
const DAY = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 35;
const KEEP_AT_LEAST = 7;
const BATCH = 500;

// The order is part of the format: only add new ones at the end.
// Drafts come before notes and the log after both, so a note signed during the backup is never lost.
// Sessions and sign-in attempts are left out: everyone signs in again after a restore.
const MODELS = ['Federation', 'User', 'Access', 'Patient', 'Draft', 'Note', 'Item', 'File', 'AuditLog', 'Passkey', 'Block', 'Override', 'Deletion'];
const collectionOf = (name) => mongoose.model(name).collection;

// The name is part of the seal, so an old backup can't be passed off as a new one
function seal(bytes, name) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(name));
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

function unseal(bytes, name) {
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}

// One byte says which collection it is, followed by the document exactly as MongoDB stores it
async function pack() {
  const gzip = createGzip();
  const chunks = [];
  gzip.on('data', (chunk) => chunks.push(chunk));
  const done = new Promise((resolve, reject) => gzip.on('end', resolve).on('error', reject));
  const counts = {};
  for (const [index, name] of MODELS.entries()) {
    counts[name] = 0;
    for await (const raw of collectionOf(name).find({}, { raw: true })) {
      counts[name] += 1;
      if (!gzip.write(Buffer.concat([Buffer.from([index]), raw]))) {
        await new Promise((resolve) => gzip.once('drain', resolve));
      }
    }
  }
  gzip.end();
  await done;
  return { bytes: Buffer.concat(chunks), counts };
}

function* unpack(bytes) {
  let position = 0;
  while (position < bytes.length) {
    const name = MODELS[bytes[position]];
    const size = bytes.readInt32LE(position + 1);
    yield { name, raw: bytes.subarray(position + 1, position + 1 + size) };
    position += 1 + size;
  }
}

function readFileBytes(file, bytes) {
  const opened = decryptBytes(bytes, file._id);
  if (createHash('sha256').update(opened).digest('hex') !== file.sha256) throw new Error('The file is changed');
}

async function loadIndex(target) {
  if (!(await target.has('db/index.json'))) return [];
  return JSON.parse(await target.load('db/index.json'));
}

// Copies of deleted files are kept as long as the database copies, and then removed
async function forgetFiles(target, now) {
  const at = { $lt: new Date(now - KEEP_DAYS * DAY), $gt: new Date(now - 2 * KEEP_DAYS * DAY) };
  const actions = ['ENTRY_DELETED', 'PATIENT_DELETED', 'DELETION_REAPPLIED', 'FILE_DELETED', 'DRAFT_DELETED'];
  for await (const { federation, details } of AuditLog.find({ action: { $in: actions }, at }).lean().cursor()) {
    for (const id of [details.file, ...(details.files ?? [])].filter(Boolean)) {
      if (await File.exists({ _id: id })) continue;
      const path = `files/${federation}/${id}`;
      if (await target.has(path)) await target.remove(path);
    }
  }
}

// Deletes again what was lawfully deleted after the backup was made
async function repeatDeletions(from) {
  if (!(await from.has('db/deletions.json'))) return 0;
  let repeated = 0;
  for (const { patient, federation, ...entry } of JSON.parse(await from.load('db/deletions.json'))) {
    const contents = {
      notes: await Note.find({ _id: { $in: entry.notes } }),
      files: await File.find({ _id: { $in: entry.files } }),
      items: await Item.find({ _id: { $in: entry.items } }),
    };
    const whole = Boolean(entry.whole && (await Patient.exists({ _id: patient })));
    if (!whole && !Object.values(contents).some((list) => list.length)) continue;
    const { notes, files, items } = entry;
    await writeLog({
      action: 'DELETION_REAPPLIED',
      federation,
      patient,
      details: { notes, files, items, ...(whole && { whole }) },
    });
    if (whole) await deletePatient(patient, contents);
    else await deleteContents(contents);
    repeated += 1;
  }
  return repeated;
}

// from: where the journal's files are. target: where the backup is kept.
export async function backUp({ from, target, now = new Date() }) {
  const name = `db/${now.toISOString().replace(/[:.]/g, '-')}.backup`;
  const { bytes, counts } = await pack();
  await target.save(name, seal(bytes, name));
  // Read it back: a backup that can't be opened is not a backup
  unseal(await target.load(name), name);

  let copied = 0;
  const damaged = [];
  for await (const file of File.find().cursor()) {
    const path = `files/${file.path}`;
    try {
      if (await target.has(path)) continue;
      const content = await from.load(file.path);
      readFileBytes(file, content);
      await target.save(path, content);
      copied += 1;
    } catch {
      // Removed from a draft while the backup was running, or really missing
      if (await File.exists({ _id: file._id })) damaged.push(String(file._id));
    }
  }

  await target.save('db/deletions.json', Buffer.from(JSON.stringify(await deletedEntries())));
  await forgetFiles(target, now);
  const missing = await missingNotes();

  const all = [...(await loadIndex(target)), { name, at: now.toISOString() }];
  const old = all.slice(0, -KEEP_AT_LEAST).filter(({ at }) => now - new Date(at) > KEEP_DAYS * DAY);
  await target.save('db/index.json', Buffer.from(JSON.stringify(all.filter((entry) => !old.includes(entry)))));
  for (const entry of old) await target.remove(entry.name);
  return { name, counts, copied, damaged, missing, removed: old.length };
}

// Restores into an empty database. Files that are already in place are never overwritten.
export async function restore({ name = 'latest', from, target }) {
  for (const model of MODELS) {
    if (await collectionOf(model).findOne({}, { projection: { _id: 1 } })) {
      throw new Error(`The database is not empty (${model}). Restore into a new, empty database`);
    }
  }
  const chosen = name === 'latest' ? (await loadIndex(from)).at(-1)?.name : name;
  if (!chosen) throw new Error('There is no backup');
  const bytes = await promisify(gunzip)(unseal(await from.load(chosen), chosen));

  let batch = [];
  let current = null;
  const save = async () => {
    if (batch.length) await collectionOf(current).insertMany(batch);
    batch = [];
  };
  for (const { name: model, raw } of unpack(bytes)) {
    if (model !== current || batch.length === BATCH) await save();
    current = model;
    batch.push(BSON.deserialize(raw, { promoteValues: false }));
  }
  await save();
  const repeated = await repeatDeletions(from);

  let copied = 0;
  for await (const file of File.find().cursor()) {
    if (await target.has(file.path)) continue;
    const path = `files/${file.path}`;
    if (!(await from.has(path))) continue; // Found and reported by checkData
    await target.save(file.path, await from.load(path));
    copied += 1;
  }
  return { name: chosen, copied, repeated };
}

// Checks that the log is unbroken, every signed note is unchanged and every file can be opened
export async function checkData({ storage }) {
  const counts = {};
  for (const name of MODELS) counts[name] = await collectionOf(name).countDocuments();
  const notes = [];
  for await (const note of Note.find().cursor()) if (!openNote(note).intact) notes.push(String(note._id));
  const files = [];
  for await (const file of File.find().cursor()) {
    try {
      readFileBytes(file, await storage.load(file.path));
    } catch {
      files.push(String(file._id));
    }
  }
  const log = await verifyLog();
  const missing = await missingNotes();
  const ok = log.ok && !notes.length && !files.length && !missing.length;
  return { ok, counts, log, notes, files, missing };
}
