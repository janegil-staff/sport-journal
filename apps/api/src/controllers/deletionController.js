// apps/api/src/controllers/deletionController.js
// Lawful deletion: helsepersonelloven §§ 43 and 44, pasientjournalforskriften § 15.
// Of one entry: done by the person who signed, or by the doctor the data controller has appointed.
import { z } from 'zod';
import { encrypt } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Block } from '../models/Block.js';
import { Deletion, DELETION_GROUNDS, DELETION_KINDS, PATIENT_GROUNDS } from '../models/Deletion.js';
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { draftAuthors, isArchived } from '../services/archive.js';
import { writeLog } from '../services/audit.js';
import { stopIfBlocked, viewFor } from '../services/blocks.js';
import { contentIds, contentsOf, deleteContents, deletePatient, journalOf } from '../services/deletions.js';
import { encryptJson, mayDelete } from '../services/journal.js';
import { basisOf, findPatient, isResponsible, mayDeleteEmpty, presentPatient, rightsFor } from '../services/patients.js';

const models = { NOTE: Note, FILE: File, ITEM: Item };

// POST /journal/deletions
export async function create(req, res) {
  const body = v.parse(
    z.object({
      kind: z.enum(DELETION_KINDS),
      id: v.id,
      ground: z.enum(DELETION_GROUNDS),
      requestedBy: z.enum(['PATIENT', 'DOCTOR']),
      reason: z.string().trim().max(1000),
      confirmed: z.literal(true), // That every condition in the law is met
    }),
    req.body
  );
  if (!body.reason) throw new HttpError(400, 'REASON_MISSING');

  const entry = await models[body.kind].findById(body.id);
  // Files in a draft are removed in the draft
  if (!entry || (body.kind === 'FILE' && entry.draft)) throw new HttpError(404, 'NOT_FOUND');
  const { patient, access } = await findPatient(entry.patient, req.accesses);
  const owner = entry.author ?? entry.addedBy;
  const root = body.kind === 'NOTE' ? entry.root : entry.note;
  stopIfBlocked(await viewFor(patient._id, req.user), { owner, root });
  if (!mayDelete(body.kind, owner, req.user, rightsFor(patient, req.accesses))) throw new HttpError(403, 'NOT_AUTHOR');
  // Signed together with its files, so one of them can't be taken out
  if (body.kind === 'FILE' && entry.note) throw new HttpError(409, 'FILE_IN_NOTE');

  const contents = await contentsOf(body.kind, entry);
  const deletion = new Deletion({
    patient: patient._id,
    federation: patient.federation,
    kind: body.kind,
    ground: body.ground,
    requestedBy: body.requestedBy,
    reason: encrypt(body.reason),
    by: req.user._id,
    byName: req.user.name,
  });
  await writeLog({
    action: 'ENTRY_DELETED',
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details: {
      deletion: deletion._id,
      kind: body.kind,
      ground: body.ground,
      requestedBy: body.requestedBy,
      ...contentIds(contents),
    },
  });
  await deletion.save();
  await deleteContents(contents);
  if (body.kind === 'NOTE') await Block.deleteMany({ patient: patient._id, note: entry.root });
  res.status(204).end();
}

// POST /journal/patients/:id/delete  The whole journal with the person.
// Only an empty journal, or one that somebody else has taken over the responsibility for.
// A journal is never deleted here just because it is old: the law has no fixed limit for that.
export async function removePatient(req, res) {
  const body = v.parse(
    z.object({
      ground: z.enum(PATIENT_GROUNDS),
      recipient: v.text.or(z.literal('')).default(''),
      reason: z.string().trim().max(1000),
      discardDrafts: z.boolean().default(false), // Only the appointed doctor
      confirmed: z.literal(true),
    }),
    req.body
  );
  if (!body.reason) throw new HttpError(400, 'REASON_MISSING');
  const { patient, access } = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  const contents = await journalOf(patient._id);
  const responsible = isResponsible(patient, req.accesses);

  if (body.ground === 'EMPTY') {
    if (!mayDeleteEmpty(patient, req.user, req.accesses)) throw new HttpError(403, 'NOT_ALLOWED');
    if (contents.notes.length || contents.items.length || contents.files.some(({ draft }) => !draft)) throw new HttpError(409, 'JOURNAL_NOT_EMPTY');
  } else {
    if (!responsible) throw new HttpError(403, 'NOT_RESPONSIBLE');
    if (!body.recipient) throw new HttpError(400, 'RECIPIENT_MISSING');
    if (!(await isArchived(patient))) throw new HttpError(409, 'NOT_ARCHIVED');
  }
  // Somebody has started on a note. It is theirs to sign or delete, unless they can't any more.
  const doctors = await draftAuthors(patient._id);
  if (doctors.length && !(responsible && body.discardDrafts)) throw new HttpError(409, 'JOURNAL_HAS_DRAFTS', { doctors });

  const { name, birthDate, idNumber } = presentPatient(patient, access);
  const deletion = new Deletion({
    patient: patient._id,
    federation: patient.federation,
    kind: 'PATIENT',
    ground: body.ground,
    reason: encrypt(body.reason),
    by: req.user._id,
    byName: req.user.name,
    ...(body.ground === 'HANDED_OVER' && {
      teams: patient.teams,
      person: encryptJson({ name, birthDate, idNumber }),
      recipient: encrypt(body.recipient),
    }),
  });
  await writeLog({
    action: 'PATIENT_DELETED',
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details: { deletion: deletion._id, ground: body.ground, whole: true, ...contentIds(contents) },
  });
  await deletion.save();
  await deletePatient(patient._id, contents);
  res.status(204).end();
}
