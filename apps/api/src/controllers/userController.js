// apps/api/src/controllers/userController.js
// Admins only see and manage doctors in their own federation.
import { z } from 'zod';
import { config } from '../config.js';
import { createToken, hashToken } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Access } from '../models/Access.js';
import { User } from '../models/User.js';
import { writeLog } from '../services/audit.js';

const present = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  hprNumber: user.hprNumber ?? null,
  hprVerifiedAt: user.hprVerifiedAt ?? null,
  active: user.active,
});

async function findDoctor(req) {
  const doctorId = v.parse(v.id, req.params.id);
  const doctor = await User.findOne({ _id: doctorId, role: 'doctor', federations: req.federationId });
  if (!doctor) throw new HttpError(404, 'NOT_FOUND');
  return doctor;
}

// GET /admin/users
export async function list(req, res) {
  const doctors = await User.find({ role: 'doctor', federations: req.federationId }).sort({ name: 1 });
  res.json({ users: doctors.map(present) });
}

// POST /admin/users
export async function create(req, res) {
  const body = v.parse(
    z.object({ name: v.text, email: v.email, hprNumber: z.string().regex(/^\d{7,9}$/) }),
    req.body
  );

  const existing = await User.findOne({ email: body.email });
  if (existing) {
    // A doctor who already works for another federation keeps one account
    if (existing.role !== 'doctor' || existing.hprNumber !== body.hprNumber) throw new HttpError(409, 'EMAIL_IN_USE');
    await writeLog({
      action: 'USER_ADDED_TO_FEDERATION',
      actor: req.user,
      federation: req.federationId,
      details: { user: existing._id },
    });
    await User.updateOne({ _id: existing._id }, { $addToSet: { federations: req.federationId } });
    return res.json({ user: present(existing), inviteToken: null });
  }

  const inviteToken = createToken();
  const doctor = new User({
    ...body,
    role: 'doctor',
    federations: [req.federationId],
    inviteHash: hashToken(inviteToken),
    inviteExpiresAt: new Date(Date.now() + config.inviteMs),
  });
  await writeLog({
    action: 'USER_CREATED',
    actor: req.user,
    federation: req.federationId,
    details: { user: doctor._id, name: doctor.name },
  });
  await doctor.save();
  return res.status(201).json({ user: present(doctor), inviteToken });
}

// POST /admin/users/:id/verify-hpr
// The admin confirms having checked identity and authorisation in Helsepersonellregisteret
export async function verifyHpr(req, res) {
  const doctor = await findDoctor(req);
  await writeLog({
    action: 'HPR_VERIFIED',
    actor: req.user,
    federation: req.federationId,
    details: { user: doctor._id, hprNumber: doctor.hprNumber },
  });
  doctor.hprVerifiedAt = new Date();
  doctor.hprVerifiedBy = req.user._id;
  await doctor.save();
  res.json({ user: present(doctor) });
}

// POST /admin/users/:id/block  Stops all access in this federation at once
export async function block(req, res) {
  const doctor = await findDoctor(req);
  await writeLog({
    action: 'USER_BLOCKED',
    actor: req.user,
    federation: req.federationId,
    details: { user: doctor._id },
  });
  const result = await Access.updateMany(
    { user: doctor._id, federation: req.federationId, revokedAt: null },
    { revokedAt: new Date(), revokedBy: req.user._id }
  );
  res.json({ revoked: result.modifiedCount });
}
