// apps/api/src/controllers/fileController.js
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { decryptBytes, encryptBytes } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Draft } from '../models/Draft.js';
import { File } from '../models/File.js';
import { writeLog } from '../services/audit.js';
import { stopIfBlocked, viewFor } from '../services/blocks.js';
import { readUpload, renderPage } from '../services/fileContent.js';
import { encryptJson, mayDelete, presentFile } from '../services/journal.js';
import { basisOf, findPatient, rightsFor } from '../services/patients.js';
import { storage } from '../services/storage.js';

const log = (req, action, { patient, access }, details) =>
  writeLog({
    action,
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details,
  });

const shortText = v.text.or(z.literal('')).default('');

async function findFile(req) {
  const file = await File.findById(v.parse(v.id, req.params.id));
  // A file in a draft is as private as the draft
  if (!file || (file.draft && !file.addedBy.equals(req.user._id))) throw new HttpError(404, 'NOT_FOUND');
  const found = await findPatient(file.patient, req.accesses);
  stopIfBlocked(await viewFor(file.patient, req.user), { owner: file.addedBy, root: file.note });
  return { file, ...found };
}

// POST /journal/patients/:id/files
export async function upload(req, res) {
  const body = v.parse(
    z.object({ data: z.base64().min(1), name: shortText, caption: shortText, draftId: v.id.optional() }),
    req.body
  );
  const found = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  const { patient } = found;
  const draft = { _id: body.draftId, author: req.user._id, patient: patient._id };
  if (body.draftId && !(await Draft.exists(draft))) throw new HttpError(404, 'NOT_FOUND');

  const received = Buffer.from(body.data, 'base64');
  if (received.length > config.maxFileBytes) throw new HttpError(413, 'FILE_TOO_LARGE');
  const { kind, pages, bytes } = await readUpload(received);

  const file = new File({
    patient: patient._id,
    federation: patient.federation,
    draft: body.draftId,
    kind,
    pages,
    info: encryptJson({ name: body.name, caption: body.caption }),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    path: 'pending',
    addedBy: req.user._id,
    addedByName: req.user.name,
  });
  file.path = `${patient.federation}/${file._id}`; // One folder for each federation

  await log(req, 'FILE_ADDED', found, { file: file._id, sha256: file.sha256 });
  await storage.save(file.path, encryptBytes(bytes, file._id));
  await file.save();
  // The draft was signed or deleted during the upload: keep the file in the journal
  if (body.draftId && !(await Draft.exists(draft))) await File.updateOne({ _id: file._id }, { $unset: { draft: 1 } });
  res.status(201).json({ file: presentFile(file) });
}

// GET /journal/drafts/:id/files
export async function listDraftFiles(req, res) {
  const draftId = v.parse(v.id, req.params.id);
  const draft = await Draft.findOne({ _id: draftId, author: req.user._id });
  if (!draft) throw new HttpError(404, 'NOT_FOUND');
  await findPatient(draft.patient, req.accesses);
  const files = await File.find({ draft: draftId }).sort({ addedAt: 1 });
  res.json({ files: files.map(presentFile) });
}

// GET /journal/files/:id
export async function show(req, res) {
  const { file, ...found } = await findFile(req);
  await log(req, 'FILE_OPENED', found, { file: file._id });
  const rights = rightsFor(found.patient, req.accesses);
  const canDelete = !file.draft && !file.note && mayDelete('FILE', file.addedBy, req.user, rights);
  res.json({ file: presentFile(file), canDelete });
}

// GET /journal/files/:id/pages/:page
export async function showPage(req, res) {
  const { file, ...found } = await findFile(req);
  const page = v.parse(z.coerce.number().int().min(1).max(file.pages), req.params.page);
  await log(req, 'FILE_OPENED', found, { file: file._id, page });
  const bytes = decryptBytes(await storage.load(file.path), file._id);
  const { width, height, jpeg } = await renderPage(file.kind, bytes, page);
  res.json({ width, height, image: jpeg.toString('base64') });
}

// DELETE /journal/files/:id  Only from an unsigned draft
export async function remove(req, res) {
  const { file, ...found } = await findFile(req);
  if (!file.draft) throw new HttpError(403, 'NOT_ALLOWED');
  await log(req, 'FILE_DELETED', found, { file: file._id });
  const { deletedCount } = await File.deleteOne({ _id: file._id, draft: file.draft });
  if (!deletedCount) throw new HttpError(403, 'NOT_ALLOWED'); // Signed at the same moment
  await storage.remove(file.path);
  res.status(204).end();
}
