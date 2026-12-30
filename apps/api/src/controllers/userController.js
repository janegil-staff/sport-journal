// apps/api/src/controllers/userController.js
// Admins only see and manage doctors in their own federation.
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Access } from '../models/Access.js';
import { User } from '../models/User.js';
import { presentAccess } from '../services/access.js';
import { writeLog } from '../services/audit.js';
import { createInvite, resetSignIn, sendInvite } from '../services/invite.js';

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

const log = (req, action, doctor, details) =>
  writeLog({ action, actor: req.user, federation: req.federationId, details: { user: doctor._id, ...details } });

// GET /admin/users
export async function list(req, res) {
  const doctors = await User.find({ role: 'doctor', federations: req.federationId }).sort({ name: 1 });
  const accesses = await Access.find({ federation: req.federationId, user: { $in: doctors.map((d) => d._id) } })
    .sort({ from: 1 })
    .populate('federation', 'name');

  const users = doctors.map((doctor) => {
    const own = accesses.filter((access) => access.user.equals(doctor._id)).map(presentAccess);
    const current = own.find(({ status }) => status === 'ACTIVE') ?? own.find(({ status }) => status === 'UPCOMING');
    return { ...present(doctor), access: current ?? null };
  });
  res.json({ users });
}

// GET /admin/users/:id
export async function show(req, res) {
  const doctor = await findDoctor(req);
  const accesses = await Access.find({ federation: req.federationId, user: doctor._id })
    .sort({ to: -1 })
    .populate('federation', 'name');
  res.json({ user: present(doctor), accesses: accesses.map(presentAccess) });
}

// POST /admin/users  Creates the doctor and emails the invitation directly to them
export async function create(req, res) {
  const body = v.parse(
    z.object({ name: v.text, email: v.email, hprNumber: z.string().regex(/^\d{7,9}$/) }),
    req.body
  );

  const existing = await User.findOne({ email: body.email });
  if (existing) {
    // A doctor who already works for another federation keeps one account
    const alreadyHere = existing.federations.some((id) => id.equals(req.federationId));
    if (existing.role !== 'doctor' || existing.hprNumber !== body.hprNumber || alreadyHere) {
      throw new HttpError(409, 'EMAIL_IN_USE');
    }
    await log(req, 'USER_ADDED_TO_FEDERATION', existing);
    await User.updateOne({ _id: existing._id }, { $addToSet: { federations: req.federationId } });
    return res.json({ user: present(existing), inviteSent: null });
  }

  const { token, setupCode, fields } = createInvite();
  const doctor = new User({ ...body, role: 'doctor', federations: [req.federationId], ...fields });
  await log(req, 'USER_CREATED', doctor, { name: doctor.name });
  await doctor.save();
  return res.status(201).json({ user: present(doctor), inviteSent: await sendInvite(doctor, token), setupCode });
}

// POST /admin/users/:id/invite  Sends a new invitation. The old link stops working.
export async function resendInvite(req, res) {
  const doctor = await findDoctor(req);
  if (doctor.active) throw new HttpError(409, 'ALREADY_ACTIVE');

  await log(req, 'INVITE_SENT', doctor);
  const { token, setupCode, fields } = createInvite();
  const result = await User.updateOne({ _id: doctor._id, active: false }, fields);
  if (result.matchedCount !== 1) throw new HttpError(409, 'ALREADY_ACTIVE');
  res.json({ inviteSent: await sendInvite(doctor, token), setupCode });
}

// POST /admin/users/:id/reset  After a lost phone or a forgotten password.
// The link goes to the doctor's own email, so the admin can't use it.
// The admin gives the doctor the setup code, so the email alone can't be used either.
export async function reset(req, res) {
  const doctor = await findDoctor(req);
  if (!doctor.active) throw new HttpError(409, 'NOT_ACTIVE');
  const result = await resetSignIn(doctor, req.user);
  if (!result) throw new HttpError(409, 'NOT_ACTIVE');
  res.json(result);
}

// POST /admin/users/:id/verify-hpr
// The admin confirms having checked identity and authorisation in Helsepersonellregisteret
export async function verifyHpr(req, res) {
  const doctor = await findDoctor(req);
  await log(req, 'HPR_VERIFIED', doctor, { hprNumber: doctor.hprNumber });
  doctor.hprVerifiedAt = new Date();
  doctor.hprVerifiedBy = req.user._id;
  await doctor.save();
  res.json({ user: present(doctor) });
}

// POST /admin/users/:id/block  Stops all access in this federation at once
export async function block(req, res) {
  const doctor = await findDoctor(req);
  await log(req, 'USER_BLOCKED', doctor);
  const result = await Access.updateMany(
    { user: doctor._id, federation: req.federationId, revokedAt: null },
    { revokedAt: new Date(), revokedBy: req.user._id }
  );
  res.json({ revoked: result.modifiedCount });
}
