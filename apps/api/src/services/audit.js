// apps/api/src/services/audit.js
// Every entry contains a keyed hash of itself and the entry before it. Changing or
// removing an entry in the database breaks the chain, and verifyLog() finds where.
// Removing the newest entries is only found by comparing with an earlier { count, lastHash }.
import { createHmac } from 'node:crypto';
import { config } from '../config.js';
import { AuditLog } from '../models/AuditLog.js';

const START = '0'.repeat(64);

function hashEntry(entry) {
  const text = JSON.stringify([
    entry.seq,
    entry.at.toISOString(),
    entry.action,
    entry.actor ? String(entry.actor) : null,
    entry.actorName ?? null,
    entry.federation ? String(entry.federation) : null,
    entry.patient ? String(entry.patient) : null,
    entry.basis ?? null,
    entry.details ?? null,
    entry.prevHash,
  ]);
  return createHmac('sha256', config.auditKey).update(text).digest('hex');
}

async function append(entry) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const last = await AuditLog.findOne().sort({ seq: -1 }).lean();
    const next = {
      ...entry,
      seq: (last?.seq ?? 0) + 1,
      at: new Date(),
      prevHash: last?.hash ?? START,
    };
    try {
      await AuditLog.create({ ...next, hash: hashEntry(next) });
      return;
    } catch (error) {
      // Another server instance took this number. Try the next one.
      if (error.code !== 11000) throw error;
    }
  }
  throw new Error('Could not write to the access log');
}

let queue = Promise.resolve();

// Call this BEFORE doing the thing it describes. If the log can't be written,
// the request fails and nothing happens without a trace.
export function writeLog({ action, actor, federation, patient, basis, details }) {
  const entry = {
    action,
    actor: actor?._id,
    actorName: actor?.name,
    federation,
    patient,
    basis,
    details: details ? JSON.parse(JSON.stringify(details)) : undefined,
  };
  const result = queue.then(() => append(entry));
  queue = result.catch(() => {});
  return result;
}

export async function verifyLog() {
  let count = 0;
  let prevHash = START;
  for await (const entry of AuditLog.find().sort({ seq: 1 }).lean().cursor()) {
    count += 1;
    if (entry.seq !== count || entry.prevHash !== prevHash || entry.hash !== hashEntry(entry)) {
      return { ok: false, brokenAt: count };
    }
    prevHash = entry.hash;
  }
  return { ok: true, count, lastHash: prevHash };
}
