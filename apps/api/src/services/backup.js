// apps/api/src/services/backup.js
// A backup has two parts, kept in another place than the originals:
//   db/<time>.backup  the whole database, packed and encrypted
//   files/...         photos and documents, still encrypted as in the journal. Each is copied once.
// Everything needs ENCRYPTION_KEY to be read, so the key must be kept somewhere else too.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { createGzip, gunzip } from 'node:zlib';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { decryptBytes } from '../lib/crypto.js';
import { File } from '../models/File.js';
import { Note } from '../models/Note.js';
import { verifyLog } from './audit.js';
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
const MODELS = ['Federation', 'User', 'Access', 'Patient', 'Draft', 'Note', 'Item', 'File', 'AuditLog', 'Passkey'];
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

  const all = [...(await loadIndex(target)), { name, at: now.toISOString() }];
  const old = all.slice(0, -KEEP_AT_LEAST).filter(({ at }) => now - new Date(at) > KEEP_DAYS * DAY);
  await target.save('db/index.json', Buffer.from(JSON.stringify(all.filter((entry) => !old.includes(entry)))));
  for (const entry of old) await target.remove(entry.name);
  return { name, counts, copied, damaged, removed: old.length };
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

  let copied = 0;
  for await (const file of File.find().cursor()) {
    if (await target.has(file.path)) continue;
    const path = `files/${file.path}`;
    if (!(await from.has(path))) continue; // Found and reported by checkData
    await target.save(file.path, await from.load(path));
    copied += 1;
  }
  return { name: chosen, copied };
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
  return { ok: log.ok && !notes.length && !files.length, counts, log, notes, files };
}
