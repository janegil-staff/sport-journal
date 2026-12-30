// apps/api/src/services/access.js
import { todayInOslo } from '../lib/dates.js';
import { Access } from '../models/Access.js';

export function accessStatus(access, today = todayInOslo()) {
  if (access.revokedAt) return 'REVOKED';
  if (today < access.from) return 'UPCOMING';
  if (today > access.to) return 'EXPIRED';
  return 'ACTIVE';
}

const DAY = 24 * 60 * 60 * 1000;
const daysBetween = (first, last) => (Date.parse(last) - Date.parse(first)) / DAY;

// What the admin should look at in an access that is open
export function accessFlags(access, today = todayInOslo()) {
  const status = accessStatus(access, today);
  if (!['ACTIVE', 'UPCOMING'].includes(status)) return [];
  const flags = [];
  if (status === 'ACTIVE' && daysBetween(today, access.to) <= 7) flags.push('ENDS_SOON');
  if (daysBetween(access.from, access.to) > 92) flags.push('LONG');
  return flags;
}

export function presentAccess(access) {
  return {
    id: String(access._id),
    federation: access.federation.name,
    team: access.team,
    event: access.event,
    from: access.from,
    to: access.to,
    rights: access.rights,
    status: accessStatus(access),
  };
}

// The accesses that are active right now and include a right
export function activeAccesses(userId, right) {
  const today = todayInOslo();
  return Access.find({
    user: userId,
    revokedAt: null,
    from: { $lte: today },
    to: { $gte: today },
    rights: right,
  }).sort({ from: 1 });
}

// Active and upcoming access for a doctor, soonest first.
// Always read from the database, so blocking works immediately.
export async function currentAccesses(userId) {
  const accesses = await Access.find({ user: userId, revokedAt: null, to: { $gte: todayInOslo() } })
    .sort({ from: 1 })
    .populate('federation', 'name');
  return accesses.map(presentAccess);
}
