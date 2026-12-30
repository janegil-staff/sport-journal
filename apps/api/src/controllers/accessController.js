// apps/api/src/controllers/accessController.js
import { z } from 'zod';
import { todayInOslo } from '../lib/dates.js';
import { HttpError } from '../lib/errors.js';
import * as v from '../lib/validate.js';
import { Access, RIGHTS } from '../models/Access.js';
import { User } from '../models/User.js';
import { presentAccess } from '../services/access.js';
import { writeLog } from '../services/audit.js';
import { matchTeam, teamsIn } from '../services/teams.js';

async function present(access) {
  await access.populate([
    { path: 'federation', select: 'name' },
    { path: 'user', select: 'name' },
  ]);
  return { ...presentAccess(access), user: { id: String(access.user._id), name: access.user.name } };
}

async function findOpenAccess(req) {
  const accessId = v.parse(v.id, req.params.id);
  const access = await Access.findOne({ _id: accessId, federation: req.federationId });
  if (!access) throw new HttpError(404, 'NOT_FOUND');
  if (access.revokedAt) throw new HttpError(409, 'ACCESS_REVOKED');
  return access;
}

// GET /admin/access
export async function list(req, res) {
  const accesses = await Access.find({ federation: req.federationId }).sort({ to: -1 });
  res.json({ accesses: await Promise.all(accesses.map(present)) });
}

// GET /admin/teams
export async function teams(req, res) {
  res.json({ teams: await teamsIn(req.federationId) });
}

// POST /admin/access
export async function grant(req, res) {
  const body = v.parse(
    z.object({
      userId: v.id,
      team: v.text,
      event: v.text,
      from: v.date,
      to: v.date,
      rights: z.array(z.enum(RIGHTS)).min(1),
    }),
    req.body
  );
  if (body.to < body.from || body.to < todayInOslo()) throw new HttpError(400, 'INVALID_PERIOD');

  const doctor = await User.findOne({ _id: body.userId, role: 'doctor', federations: req.federationId });
  if (!doctor) throw new HttpError(404, 'NOT_FOUND');
  if (!doctor.hprVerifiedAt) throw new HttpError(409, 'HPR_NOT_VERIFIED');

  const { userId, ...fields } = body;
  fields.team = await matchTeam(req.federationId, body.team);
  const access = new Access({
    ...fields,
    rights: [...new Set(body.rights)],
    user: userId,
    federation: req.federationId,
    grantedBy: req.user._id,
  });
  await writeLog({
    action: 'ACCESS_GRANTED',
    actor: req.user,
    federation: req.federationId,
    details: { access: access._id, user: userId, ...fields },
  });
  await access.save();
  res.status(201).json({ access: await present(access) });
}

// PATCH /admin/access/:id  Changes the last day
export async function extend(req, res) {
  const body = v.parse(z.object({ to: v.date }), req.body);
  const access = await findOpenAccess(req);
  if (body.to < access.from || body.to < todayInOslo()) throw new HttpError(400, 'INVALID_PERIOD');

  await writeLog({
    action: 'ACCESS_PERIOD_CHANGED',
    actor: req.user,
    federation: req.federationId,
    details: { access: access._id, user: access.user, from: access.to, to: body.to },
  });
  // The filter makes sure a block at the same moment always wins
  const updated = await Access.findOneAndUpdate({ _id: access._id, revokedAt: null }, { to: body.to }, { returnDocument: 'after' });
  if (!updated) throw new HttpError(409, 'ACCESS_REVOKED');
  res.json({ access: await present(updated) });
}

// POST /admin/access/:id/revoke
export async function revoke(req, res) {
  const access = await findOpenAccess(req);
  await writeLog({
    action: 'ACCESS_REVOKED',
    actor: req.user,
    federation: req.federationId,
    details: { access: access._id, user: access.user },
  });
  access.revokedAt = new Date();
  access.revokedBy = req.user._id;
  await access.save();
  res.json({ access: await present(access) });
}
