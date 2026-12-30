// apps/api/src/models/Override.js
// A doctor opened blocked information, in an emergency or because the patient agreed.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const OVERRIDE_KINDS = ['EMERGENCY', 'CONSENT'];

const schema = new mongoose.Schema({
  patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
  federation: { type: ObjectId, ref: 'Federation', required: true },
  user: { type: ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  kind: { type: String, enum: OVERRIDE_KINDS, required: true },
  reason: { type: String, required: true }, // Encrypted
  at: { type: Date, default: Date.now },
  until: { type: Date, required: true },
});

export const Override = mongoose.model('Override', schema);
