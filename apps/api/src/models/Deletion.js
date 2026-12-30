// apps/api/src/models/Deletion.js
// That something was deleted from the journal, by whom and why. Never what it said.
// PATIENT is the whole journal with the person.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const DELETION_KINDS = ['NOTE', 'FILE', 'ITEM'];
// EMPTY: registered by mistake, or everything in the journal is already lawfully deleted.
// HANDED_OVER: another business or the national archive has taken over the responsibility.
export const PATIENT_GROUNDS = ['EMPTY', 'HANDED_OVER'];
// Helsepersonelloven § 43 first paragraph no. 1 and 2, and § 44
export const DELETION_GROUNDS = ['MISLEADING', 'UNNECESSARY', 'WRONG_PERSON'];

const schema = new mongoose.Schema({
  patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
  federation: { type: ObjectId, ref: 'Federation', required: true },
  kind: { type: String, enum: [...DELETION_KINDS, 'PATIENT'], required: true },
  ground: { type: String, enum: [...DELETION_GROUNDS, ...PATIENT_GROUNDS], required: true },
  requestedBy: { type: String, enum: ['PATIENT', 'DOCTOR'], required() { return this.kind !== 'PATIENT'; } },
  // Only when handed over, so a patient who asks can be told where the journal is
  teams: { type: [String], default: undefined },
  person: String, // Encrypted name, date of birth and identity number
  recipient: String, // Encrypted
  reason: { type: String, required: true }, // Encrypted
  at: { type: Date, default: Date.now },
  by: { type: ObjectId, ref: 'User', required: true },
  byName: { type: String, required: true },
});

export const Deletion = mongoose.model('Deletion', schema);
