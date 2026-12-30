// apps/api/src/controllers/journalController.js
import { z } from 'zod';
import { decrypt } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Deletion } from '../models/Deletion.js';
import { Draft } from '../models/Draft.js';
import { File } from '../models/File.js';
import { Item, ITEM_TYPES, MEDICINE_FIELDS, PERMANENT_TYPES } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { Override } from '../models/Override.js';
import { User } from '../models/User.js';
import { writeLog } from '../services/audit.js';
import { presentBlock, presentOverride, stopIfBlocked, viewFor } from '../services/blocks.js';
import { storage } from '../services/storage.js';
import {
  buildNote,
  CONTACTS,
  decryptJson,
  encryptJson,
  FIELDS,
  mayDelete,
  presentDraft,
  presentFile,
  presentItem,
  presentListedNote,
  presentNote,
} from '../services/journal.js';
import { basisOf, findPatient, isResponsible, mayDeleteEmpty, rightsFor } from '../services/patients.js';

const longText = z.string().max(10_000).default('');
const contentSchema = z.object({
  history: longText,
  findings: longText,
  assessment: longText,
  plan: longText,
  diagnosis: z.string().max(200).default(''),
  diagnosisCode: z.string().max(20).default(''),
  // Left out by older versions of the app
  place: z.string().max(200).default(''),
  contact: z.enum(CONTACTS).or(z.literal('')).default(''),
});
const noteFields = { content: contentSchema, consultationAt: z.iso.datetime() };
const shortText = v.text.or(z.literal('')).default('');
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
  return { ...ready, place: content.place?.trim() ?? '', contact: content.contact ?? '' };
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
  const found = await findPatient(note.patient, req.accesses);
  const view = await viewFor(note.patient, req.user);
  // Whoever signed one of the versions can read them all
  if (!(await Note.exists({ root: note.root, author: req.user._id }))) {
    stopIfBlocked(view, { owner: note.author, root: note.root });
  }
  return { note, view, ...found };
}

// Blocks, and what was opened or deleted. Those who are shut out only learn that something is blocked.
async function decisions(patient, view, rights) {
  const responsible = rights.includes('RESPONSIBLE');
  const open = !view.applies;
  const users = await User.find({ _id: { $in: view.blocks.flatMap((block) => block.users) } }, 'name');
  const names = new Map(users.map(({ _id, name }) => [String(_id), name]));
  const overrides = open && view.blocks.length ? await Override.find({ patient: patient._id }).sort({ at: -1 }) : [];
  const deletions = responsible ? await Deletion.find({ patient: patient._id }).sort({ at: -1 }) : [];
  return {
    blocked: view.applies,
    overrideUntil: view.overrideUntil,
    blocks: open || responsible ? view.blocks.map((block) => presentBlock(block, names)) : [],
    overrides: overrides.map(presentOverride),
    deletions: deletions.map(({ _id, kind, ground, requestedBy, reason, at, byName }) => ({
      id: String(_id),
      kind,
      ground,
      requestedBy,
      reason: decrypt(reason),
      at,
      name: byName,
    })),
    canBlock: rights.includes('WRITE'),
    canEndBlocks: rights.includes('WRITE') && (open || responsible),
  };
}

// GET /journal/patients/:id
export async function show(req, res) {
  const found = await findPatient(idFrom(req), req.accesses);
  const { patient } = found;
  const rights = rightsFor(patient, req.accesses);
  const view = await viewFor(patient._id, req.user);
  const visible = (list) => list.filter(({ addedBy }) => view.maySee({ owner: addedBy }));
  const deletable = (kind, { addedBy }) => ({ canDelete: mayDelete(kind, addedBy, req.user, rights) });
  const [everyNote, drafts, everyItem, everyFile] = await Promise.all([
    Note.find({ patient: patient._id }).sort({ version: -1 }),
    Draft.find({ patient: patient._id, author: req.user._id }).sort({ updatedAt: -1 }),
    Item.find({ patient: patient._id }).sort({ addedAt: 1 }),
    // Files in a note are shown with the note, and files in a draft only to its author
    File.find({ patient: patient._id, note: null, draft: null }).sort({ addedAt: -1 }),
  ]);

  const own = new Set(everyNote.filter(({ author }) => author.equals(req.user._id)).map(({ root }) => String(root)));
  const allNotes = everyNote.filter(({ author, root }) => own.has(String(root)) || view.maySee({ owner: author, root }));
  const [items, files] = [everyItem, everyFile].map(visible);
  const ofType = (wanted) =>
    items.filter(({ type }) => type === wanted).map((item) => ({ ...presentItem(item), ...deletable('ITEM', item) }));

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
    ...(await decisions(patient, view, rights)),
    cave: ofType('CAVE'),
    medications: ofType('MEDICATION'),
    consents: ofType('CONSENT'),
    reservations: ofType('RESERVATION'),
    refusals: ofType('REFUSAL'),
    retention: ofType('RETENTION'),
    notes: notes.map(presentListedNote),
    drafts: drafts.map(({ _id, updatedAt }) => ({ id: String(_id), updatedAt })),
    files: files.map((file) => ({ ...presentFile(file), ...deletable('FILE', file) })),
    canWrite: rights.includes('WRITE'),
    canAttach: rights.includes('ATTACH'),
    canExport: rights.includes('EXPORT'),
    // On what grounds this doctor may delete the whole journal
    canDeletePatient: [
      ...(!view.applies && ![everyNote, everyItem, everyFile].some((list) => list.length) && mayDeleteEmpty(patient, req.user, req.accesses)
        ? ['EMPTY']
        : []),
      ...(isResponsible(patient, req.accesses) ? ['HANDED_OVER'] : []),
    ],
  });
}

// POST /journal/patients/:id/items
export async function addItem(req, res) {
  const body = v.parse(
    z.object({
      type: z.enum(ITEM_TYPES),
      name: v.text,
      details: z.string().trim().max(1000).default(''),
      medicine: z.object(Object.fromEntries(MEDICINE_FIELDS.map((field) => [field, shortText]))).optional(),
    }),
    req.body
  );
  // A decision without a reason is no use to the patient or to anyone who checks it
  if (PERMANENT_TYPES.includes(body.type) && !body.details) throw new HttpError(400, 'REASON_MISSING');
  const found = await findPatient(idFrom(req), req.accesses);
  const item = new Item({
    patient: found.patient._id,
    federation: found.patient.federation,
    type: body.type,
    content: encryptJson({
      name: body.name,
      details: body.details,
      ...(body.type === 'MEDICATION' && body.medicine),
    }),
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
  stopIfBlocked(await viewFor(item.patient, req.user), { owner: item.addedBy });
  if (PERMANENT_TYPES.includes(item.type)) throw new HttpError(403, 'NOT_ALLOWED');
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
  const { note, view, ...found } = await findNote(req);
  const rights = rightsFor(found.patient, req.accesses);
  const versions = await Note.find({ root: note.root }).sort({ version: -1 });
  const [newest, ...earlier] = versions;
  const files = await File.find({ note: note.root });
  await log(req, 'NOTE_OPENED', found, { notes: versions.map(({ _id }) => _id), files: files.map(({ _id }) => _id) });
  res.json({
    note: presentNote(newest, files),
    earlier: earlier.map((version) => presentNote(version, files)),
    canCorrect: rights.includes('SIGN') && (rights.includes('RESPONSIBLE') || newest.author.equals(req.user._id)),
    canDelete: mayDelete('NOTE', newest.author, req.user, rights),
    canBlock: rights.includes('WRITE'),
    // Those who are shut out and have opened it can't see the details of the block
    blocked: view.blocks.some((block) => !block.note || block.note.equals(note.root)),
  });
}

// POST /journal/notes/:id/corrections
export async function correctNote(req, res) {
  const body = v.parse(z.object({ ...noteFields, reason: z.string().trim().max(1000) }), req.body);
  if (!body.reason) throw new HttpError(400, 'REASON_MISSING');
  const { note, patient, access } = await findNote(req);
  const responsible = rightsFor(patient, req.accesses).includes('RESPONSIBLE');
  if (!responsible && !note.author.equals(req.user._id)) throw new HttpError(403, 'NOT_AUTHOR');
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
