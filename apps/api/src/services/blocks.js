// apps/api/src/services/blocks.js
import { decrypt } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { Block } from '../models/Block.js';
import { Override } from '../models/Override.js';

// What the patient's blocks mean for this doctor
export async function viewFor(patientId, user) {
  const [blocks, override] = await Promise.all([
    Block.find({ patient: patientId, endedAt: null }).sort({ addedAt: 1 }),
    Override.findOne({ patient: patientId, user: user._id, until: { $gt: new Date() } }).sort({ until: -1 }),
  ]);
  const concern = blocks.filter(
    (block) => !block.addedBy.equals(user._id) && (block.everyone || block.users.some((id) => id.equals(user._id)))
  );
  const all = concern.some((block) => !block.note);
  const roots = new Set(concern.map((block) => String(block.note)));
  const applies = concern.length > 0;
  return {
    blocks,
    applies,
    overrideUntil: applies ? (override?.until ?? null) : null,
    // owner: who added it. Doctors can always read what they wrote themselves.
    maySee({ owner, root }) {
      return !applies || Boolean(override) || owner.equals(user._id) || !(all || (root && roots.has(String(root))));
    },
  };
}

// Patients who have blocked the whole journal for somebody. Anyone can read a paper, so what
// they blocked is left out of it, also when the doctor who prints it can see it in the app.
export async function blockedJournals(patientIds) {
  const blocks = await Block.find({ patient: { $in: patientIds }, note: null, endedAt: null }, 'patient');
  return new Set(blocks.map(({ patient }) => String(patient)));
}

export function stopIfBlocked(view, entry) {
  if (!view.maySee(entry)) throw new HttpError(403, 'BLOCKED');
}

// The full journal can't be exported by somebody who may not see all of it
export function stopIfAnyBlocked(view) {
  if (view.applies && !view.overrideUntil) throw new HttpError(403, 'BLOCKED');
}

export function presentBlock(block, names) {
  return {
    id: String(block._id),
    noteId: block.note ? String(block.note) : null,
    everyone: block.everyone,
    doctors: block.users.map((id) => names.get(String(id)) ?? '–'),
    wish: decrypt(block.wish),
    addedAt: block.addedAt,
    addedByName: block.addedByName,
  };
}

export const presentOverride = (override) => ({
  id: String(override._id),
  name: override.userName,
  kind: override.kind,
  reason: decrypt(override.reason),
  at: override.at,
});
