// apps/api/src/controllers/auditController.js
import { z } from 'zod';
import * as v from '../lib/validate.js';
import { AuditLog } from '../models/AuditLog.js';
import { verifyLog } from '../services/audit.js';

// GET /admin/audit?before=120  Newest first, 50 at a time
export async function list(req, res) {
  const { before } = v.parse(z.object({ before: z.coerce.number().int().positive().optional() }), req.query);
  const filter = { federation: req.federationId };
  if (before) filter.seq = { $lt: before };
  const entries = await AuditLog.find(filter).sort({ seq: -1 }).limit(50).lean();
  res.json({
    entries: entries.map(({ seq, at, action, actorName, basis, details }) => ({
      seq,
      at,
      action,
      actorName,
      basis: basis ?? null,
      details: details ?? null,
    })),
  });
}

// GET /admin/audit/verify
export async function verify(req, res) {
  res.json(await verifyLog());
}
