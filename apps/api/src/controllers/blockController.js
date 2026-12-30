// apps/api/src/controllers/blockController.js
// The patient's right to keep information from other doctors: helsepersonelloven § 29
import { z } from 'zod';
import { config } from '../config.js';
import { todayInOslo } from '../lib/dates.js';
import { encrypt } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Access } from '../models/Access.js';
import { Block } from '../models/Block.js';
import { Note } from '../models/Note.js';
import { Override, OVERRIDE_KINDS } from '../models/Override.js';
import { User } from '../models/User.js';
import { writeLog } from '../services/audit.js';
import { stopIfBlocked, viewFor } from '../services/blocks.js';
import { basisOf, findPatient, rightsFor } from '../services/patients.js';

const reasonText = z.string().trim().max(1000);

const log = (req, action, { patient, access }, details) =>
  writeLog({
    action,
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details,
  });

// Doctors who can open this patient now or later, except the one who asks
async function doctorsFor(patient, user) {
  const ids = await Access.distinct('user', {
    federation: patient.federation,
    team: { $in: patient.teams },
    revokedAt: null,
    to: { $gte: todayInOslo() },
    user: { $ne: user._id },
  });
  return User.find({ _id: { $in: ids }, role: 'doctor' }, 'name').sort({ name: 1 });
}

// GET /journal/patients/:id/doctors
export async function doctors(req, res) {
  const { patient } = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  const found = await doctorsFor(patient, req.user);
  res.json({ doctors: found.map(({ _id, name }) => ({ id: String(_id), name })) });
}

// POST /journal/patients/:id/blocks
export async function add(req, res) {
  const body = v.parse(
    z.object({ noteId: v.id.optional(), everyone: z.boolean(), users: z.array(v.id).max(200).default([]), wish: reasonText }),
    req.body
  );
  if (!body.wish) throw new HttpError(400, 'REASON_MISSING');
  const found = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  const { patient } = found;
  const view = await viewFor(patient._id, req.user);

  let root;
  if (body.noteId) {
    const note = await Note.findOne({ _id: body.noteId, patient: patient._id });
    if (!note) throw new HttpError(404, 'NOT_FOUND');
    stopIfBlocked(view, { owner: note.author, root: note.root });
    root = note.root;
  }
  const known = new Set((await doctorsFor(patient, req.user)).map(({ _id }) => String(_id)));
  const users = body.everyone ? [] : [...new Set(body.users)];
  if (!body.everyone && (!users.length || !users.every((id) => known.has(id)))) throw new HttpError(400, 'CHOOSE_DOCTORS');

  const block = new Block({
    patient: patient._id,
    federation: patient.federation,
    note: root,
    everyone: body.everyone,
    users,
    wish: encrypt(body.wish),
    addedBy: req.user._id,
    addedByName: req.user.name,
  });
  await log(req, 'BLOCK_ADDED', found, { block: block._id, note: root, everyone: body.everyone, users });
  await block.save();
  res.status(201).json({ block: { id: String(block._id) } });
}

// POST /journal/blocks/:id/end  When the patient has changed their mind
export async function end(req, res) {
  const block = await Block.findById(v.parse(v.id, req.params.id));
  if (!block) throw new HttpError(404, 'NOT_FOUND');
  const found = await findPatient(block.patient, req.accesses);
  // Opening in an emergency doesn't give the right to end the block
  const view = await viewFor(found.patient._id, req.user);
  if (view.applies && !rightsFor(found.patient, req.accesses).includes('RESPONSIBLE')) throw new HttpError(403, 'BLOCKED');
  if (!block.endedAt) {
    await log(req, 'BLOCK_ENDED', found, { block: block._id });
    await Block.updateOne(
      { _id: block._id, endedAt: null },
      { endedAt: new Date(), endedBy: req.user._id, endedByName: req.user.name }
    );
  }
  res.status(204).end();
}

// POST /journal/patients/:id/override  Opens everything for this doctor for a short time
export async function override(req, res) {
  const body = v.parse(z.object({ kind: z.enum(OVERRIDE_KINDS), reason: reasonText }), req.body);
  if (!body.reason) throw new HttpError(400, 'REASON_MISSING');
  const found = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  const { patient } = found;
  if (!(await viewFor(patient._id, req.user)).applies) throw new HttpError(409, 'NOT_BLOCKED');
  const opened = new Override({
    patient: patient._id,
    federation: patient.federation,
    user: req.user._id,
    userName: req.user.name,
    kind: body.kind,
    reason: encrypt(body.reason),
    until: new Date(Date.now() + config.overrideMs),
  });
  // The reason can be health information, so the log only says that there is one
  await log(req, 'BLOCK_OVERRIDDEN', found, { override: opened._id, kind: body.kind, until: opened.until });
  await opened.save();
  res.status(201).json({ until: opened.until });
}
