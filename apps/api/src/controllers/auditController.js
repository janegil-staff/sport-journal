// apps/api/src/controllers/auditController.js
import { z } from 'zod';
import * as v from '../lib/validate.js';
import { AuditLog } from '../models/AuditLog.js';
import { User } from '../models/User.js';
import { verifyLog } from '../services/audit.js';

const PAGE = 50;

// Admins see that a doctor opened records, but not which patients it was
function withoutPatients(details) {
  if (!details?.patients) return details ?? null;
  const { patients, ...rest } = details;
  return { ...rest, count: patients.length };
}

// GET /admin/audit?before=120  Newest first, 50 at a time
export async function list(req, res) {
  const { before } = v.parse(z.object({ before: z.coerce.number().int().positive().optional() }), req.query);
  const filter = { federation: req.federationId };
  if (before) filter.seq = { $lt: before };
  const found = await AuditLog.find(filter).sort({ seq: -1 }).limit(PAGE + 1).lean();
  const entries = found.slice(0, PAGE);

  const userIds = [...new Set(entries.map((entry) => entry.details?.user).filter(Boolean))];
  const users = await User.find({ _id: { $in: userIds } }, 'name').lean();
  const names = new Map(users.map((user) => [String(user._id), user.name]));

  res.json({
    entries: entries.map(({ seq, at, action, actorName, basis, details }) => ({
      seq,
      at,
      action,
      actorName: actorName ?? null,
      subject: names.get(details?.user) ?? details?.name ?? null,
      basis: basis ?? null,
      details: withoutPatients(details),
    })),
    next: found.length > PAGE ? entries.at(-1).seq : null,
  });
}

// GET /admin/audit/verify
export async function verify(req, res) {
  res.json(await verifyLog());
}
