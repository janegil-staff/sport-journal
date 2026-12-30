// apps/api/src/models/Item.js
// One line in the CAVE, medicine, consent or reservation list. Lines are ended, not deleted, so the history is kept.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const ITEM_TYPES = ['CAVE', 'MEDICATION', 'CONSENT', 'RESERVATION'];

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
