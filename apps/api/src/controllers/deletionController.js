// apps/api/src/controllers/deletionController.js
// Lawful deletion: helsepersonelloven §§ 43 and 44, pasientjournalforskriften § 15.
// Done by the person who signed, or by the doctor the data controller has appointed.
import { z } from 'zod';
import { encrypt } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Block } from '../models/Block.js';
import { Deletion, DELETION_GROUNDS, DELETION_KINDS } from '../models/Deletion.js';
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { writeLog } from '../services/audit.js';
import { stopIfBlocked, viewFor } from '../services/blocks.js';
import { contentIds, contentsOf, deleteContents } from '../services/deletions.js';
import { mayDelete } from '../services/journal.js';
import { basisOf, findPatient, rightsFor } from '../services/patients.js';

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
