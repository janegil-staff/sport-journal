// apps/api/src/models/Deletion.js
// That something was deleted from the journal, by whom and why. Never what it said.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const DELETION_KINDS = ['NOTE', 'FILE', 'ITEM'];
// Helsepersonelloven § 43 first paragraph no. 1 and 2, and § 44
export const DELETION_GROUNDS = ['MISLEADING', 'UNNECESSARY', 'WRONG_PERSON'];

const schema = new mongoose.Schema({
  patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
  federation: { type: ObjectId, ref: 'Federation', required: true },
  kind: { type: String, enum: DELETION_KINDS, required: true },
  ground: { type: String, enum: DELETION_GROUNDS, required: true },
  requestedBy: { type: String, enum: ['PATIENT', 'DOCTOR'], required: true },
  reason: { type: String, required: true }, // Encrypted
  at: { type: Date, default: Date.now },
  by: { type: ObjectId, ref: 'User', required: true },
  byName: { type: String, required: true },
});

export const Deletion = mongoose.model('Deletion', schema);
