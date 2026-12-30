// apps/api/src/models/Item.js
// One line in the CAVE, medicine, consent or reservation list, a refused request to correct
// or delete, or an assessment of whether the journal is still needed. Lines are ended, not deleted, so the history is kept.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const ITEM_TYPES = ['CAVE', 'MEDICATION', 'CONSENT', 'RESERVATION', 'REFUSAL', 'RETENTION'];
// What a medicine has besides its name (pasientjournalforskriften § 6 e). Encrypted like the rest.
export const MEDICINE_FIELDS = ['substance', 'strength', 'dose', 'indication', 'given'];
// Decisions that were made. They don't end.
export const PERMANENT_TYPES = ['REFUSAL', 'RETENTION'];

const schema = new mongoose.Schema({
  patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
  federation: { type: ObjectId, ref: 'Federation', required: true },
  type: { type: String, enum: ITEM_TYPES, required: true },
  content: { type: String, required: true }, // Encrypted
  addedAt: { type: Date, default: Date.now },
  addedBy: { type: ObjectId, ref: 'User', required: true },
  addedByName: { type: String, required: true },
  endedAt: Date,
  endedBy: { type: ObjectId, ref: 'User' },
  endedByName: String,
});

export const Item = mongoose.model('Item', schema);
