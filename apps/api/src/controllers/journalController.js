// apps/api/src/controllers/journalController.js
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Draft } from '../models/Draft.js';
import { File } from '../models/File.js';
import { Item, ITEM_TYPES } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { writeLog } from '../services/audit.js';
import { storage } from '../services/storage.js';
import {
  buildNote,
  decryptJson,
  encryptJson,
  FIELDS,
  presentDraft,
  presentFile,
  presentItem,
  presentListedNote,
  presentNote,
} from '../services/journal.js';
import { basisOf, findPatient, rightsFor } from '../services/patients.js';

const longText = z.string().max(10_000).default('');
const contentSchema = z.object({
  history: longText,
  findings: longText,
  assessment: longText,
  plan: longText,
  diagnosis: z.string().max(200).default(''),
  diagnosisCode: z.string().max(20).default(''),
});
const noteFields = { content: contentSchema, consultationAt: z.iso.datetime() };
const version = z.number().int().min(0);

// ICPC-2 (L77) or ICD-10 (S93.4, S934)
const DIAGNOSIS_CODE = /^[A-Z]\d{2}(\.?\d{1,2})?$/;

// A draft can be incomplete. A signed note can't.
function readyToSign(content, consultationAt) {
  const ready = Object.fromEntries(FIELDS.map((field) => [field, content[field].trim()]));
  ready.diagnosisCode = ready.diagnosisCode.toUpperCase();
  if (!FIELDS.some((field) => ready[field])) throw new HttpError(400, 'NOTE_EMPTY');
  if (ready.diagnosisCode && !DIAGNOSIS_CODE.test(ready.diagnosisCode)) {
    throw new HttpError(400, 'INVALID_DIAGNOSIS_CODE');
  }
  // Phones can be a few minutes off
  const time = new Date(consultationAt).getTime();
  if (time > Date.now() + 5 * 60 * 1000 || time < Date.UTC(1950, 0)) throw new HttpError(400, 'INVALID_CONSULTATION');
  return ready;
}

const log = (req, action, { patient, access }, details) =>
  writeLog({
    action,
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details,
  });

const idFrom = (req) => v.parse(v.id, req.params.id);

async function findOwnDraft(req) {
  const draft = await Draft.findOne({ _id: idFrom(req), author: req.user._id });
  if (!draft) throw new HttpError(404, 'NOT_FOUND');
  return { draft, ...(await findPatient(draft.patient, req.accesses)) };
}

async function findNote(req) {
  const note = await Note.findById(idFrom(req));
  if (!note) throw new HttpError(404, 'NOT_FOUND');
  return { note, ...(await findPatient(note.patient, req.accesses)) };
}

// GET /journal/patients/:id
export async function show(req, res) {
  const found = await findPatient(idFrom(req), req.accesses);
  const { patient } = found;
  const rights = rightsFor(patient, req.accesses);
  const ofType = (list, wanted) => list.filter(({ type }) => type === wanted).map(presentItem);
  const [allNotes, drafts, items, files] = await Promise.all([
    Note.find({ patient: patient._id }).sort({ version: -1 }),
    Draft.find({ patient: patient._id, author: req.user._id }).sort({ updatedAt: -1 }),
    Item.find({ patient: patient._id }).sort({ addedAt: 1 }),
    // Files in a note are shown with the note, and files in a draft only to its author
    File.find({ patient: patient._id, note: null, draft: null }).sort({ addedAt: -1 }),
  ]);

  // Only the newest version of each note
  const newest = new Map();
  for (const note of allNotes) if (!newest.has(String(note.root))) newest.set(String(note.root), note);
  const notes = [...newest.values()].sort((a, b) => b.consultationAt - a.consultationAt);

  await log(req, 'JOURNAL_OPENED', found, {
    notes: notes.map(({ _id }) => _id),
    items: items.map(({ _id }) => _id),
    files: files.map(({ _id }) => _id),
  });
  res.json({
    cave: ofType(items, 'CAVE'),
    medications: ofType(items, 'MEDICATION'),
    consents: ofType(items, 'CONSENT'),
    reservations: ofType(items, 'RESERVATION'),
    notes: notes.map(presentListedNote),
    drafts: drafts.map(({ _id, updatedAt }) => ({ id: String(_id), updatedAt })),
    files: files.map(presentFile),
    canWrite: rights.includes('WRITE'),
    canAttach: rights.includes('ATTACH'),
    canExport: rights.includes('EXPORT'),
  });
}

// POST /journal/patients/:id/items
export async function addItem(req, res) {
  const body = v.parse(
    z.object({ type: z.enum(ITEM_TYPES), name: v.text, details: v.text.or(z.literal('')).default('') }),
    req.body
  );
  const found = await findPatient(idFrom(req), req.accesses);
  const item = new Item({
    patient: found.patient._id,
    federation: found.patient.federation,
    type: body.type,
    content: encryptJson({ name: body.name, details: body.details }),
    addedBy: req.user._id,
    addedByName: req.user.name,
  });
  await log(req, 'ITEM_ADDED', found, { item: item._id });
  await item.save();
  res.status(201).json({ item: presentItem(item) });
}

// POST /journal/items/:id/end
export async function endItem(req, res) {
  const item = await Item.findById(idFrom(req));
  if (!item) throw new HttpError(404, 'NOT_FOUND');
  const found = await findPatient(item.patient, req.accesses);
  if (!item.endedAt) {
    await log(req, 'ITEM_ENDED', found, { item: item._id });
    await Item.updateOne(
      { _id: item._id, endedAt: null },
      { endedAt: new Date(), endedBy: req.user._id, endedByName: req.user.name }
    );
  }
  res.status(204).end();
}

// POST /journal/patients/:id/drafts
export async function createDraft(req, res) {
  const body = v.parse(z.object(noteFields), req.body);
  const found = await findPatient(idFrom(req), req.accesses);
  const draft = new Draft({
    patient: found.patient._id,
    author: req.user._id,
    consultationAt: body.consultationAt,
    content: encryptJson(body.content),
  });
  await log(req, 'DRAFT_CREATED', found, { draft: draft._id });
  await draft.save();
  res.status(201).json({ draft: presentDraft(draft) });
}

// GET /journal/drafts/:id
export async function showDraft(req, res) {
  const { draft, ...found } = await findOwnDraft(req);
  await log(req, 'DRAFT_OPENED', found, { draft: draft._id });
  res.json({ draft: presentDraft(draft) });
}

// PUT /journal/drafts/:id
// The app saves while the doctor types, so these are not logged one by one
export async function saveDraft(req, res) {
  const body = v.parse(z.object({ ...noteFields, version }), req.body);
  const { draft } = await findOwnDraft(req);
  if (draft.__v !== body.version) throw new HttpError(409, 'DRAFT_CHANGED');
  draft.set({ consultationAt: body.consultationAt, content: encryptJson(body.content) });
  draft.increment();
  try {
    await draft.save();
  } catch (error) {
    if (['VersionError', 'DocumentNotFoundError'].includes(error.name)) throw new HttpError(409, 'DRAFT_CHANGED');
    throw error;
  }
  res.json({ draft: presentDraft(draft) });
}

// DELETE /journal/drafts/:id
export async function deleteDraft(req, res) {
  const { draft, ...found } = await findOwnDraft(req);
  const files = await File.find({ draft: draft._id });
  await log(req, 'DRAFT_DELETED', found, { draft: draft._id, files: files.map(({ _id }) => _id) });
  await File.deleteMany({ draft: draft._id });
  await Promise.all(files.map((file) => storage.remove(file.path)));
  await draft.deleteOne();
  res.status(204).end();
}

// POST /journal/drafts/:id/sign
export async function signDraft(req, res) {
  const body = v.parse(z.object({ version }), req.body);
  const { draft, patient, access } = await findOwnDraft(req);
  if (draft.__v !== body.version) throw new HttpError(409, 'DRAFT_CHANGED');

  await access.populate('federation', 'name');
  const files = await File.find({ draft: draft._id }).sort({ addedAt: 1 });
  // The note takes over the draft's id, so pressing twice can't make two notes
  const note = buildNote({
    id: draft._id,
    patient,
    access,
    author: req.user,
    consultationAt: draft.consultationAt,
    content: readyToSign(decryptJson(draft.content), draft.consultationAt),
    files: files.map(({ _id, sha256 }) => ({ file: _id, sha256 })),
  });
  await log(req, 'NOTE_SIGNED', { patient, access }, { note: note._id, seal: note.seal });
  try {
    await note.save();
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  await File.updateMany({ _id: { $in: files.map(({ _id }) => _id) } }, { $set: { note: note._id }, $unset: { draft: 1 } });
  // Added while signing: not part of the note, so it goes to the journal instead
  await File.updateMany({ draft: draft._id }, { $unset: { draft: 1 } });
  await Draft.deleteOne({ _id: draft._id });
  res.status(201).json({ note: { id: String(note._id) } });
}

// GET /journal/notes/:id  Always answers with the newest version, and the earlier ones
export async function showNote(req, res) {
  const { note, ...found } = await findNote(req);
  const versions = await Note.find({ root: note.root }).sort({ version: -1 });
  const [newest, ...earlier] = versions;
  const files = await File.find({ note: note.root });
  await log(req, 'NOTE_OPENED', found, { notes: versions.map(({ _id }) => _id), files: files.map(({ _id }) => _id) });
  res.json({
    note: presentNote(newest, files),
    earlier: earlier.map((version) => presentNote(version, files)),
    canCorrect: newest.author.equals(req.user._id) && rightsFor(found.patient, req.accesses).includes('SIGN'),
  });
}

// POST /journal/notes/:id/corrections
export async function correctNote(req, res) {
  const body = v.parse(z.object({ ...noteFields, reason: z.string().trim().max(1000) }), req.body);
  if (!body.reason) throw new HttpError(400, 'REASON_MISSING');
  const { note, patient, access } = await findNote(req);
  if (!note.author.equals(req.user._id)) throw new HttpError(403, 'NOT_AUTHOR');
  if (await Note.exists({ root: note.root, version: { $gt: note.version } })) throw new HttpError(409, 'NOTE_CHANGED');

  await access.populate('federation', 'name');
  const corrected = buildNote({
    patient,
    access,
    author: req.user,
    consultationAt: new Date(body.consultationAt),
    content: readyToSign(body.content, body.consultationAt),
    corrects: note,
    files: note.files,
    reason: body.reason,
  });
  await log(req, 'NOTE_CORRECTED', { patient, access }, { note: corrected._id, corrects: note._id, seal: corrected.seal });
  try {
    await corrected.save();
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'NOTE_CHANGED');
    throw error;
  }
  res.status(201).json({ note: { id: String(corrected._id) } });
}
