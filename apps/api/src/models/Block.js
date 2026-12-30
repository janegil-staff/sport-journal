// apps/api/src/models/Block.js
// The patient's wish to keep information from other doctors (sperring). For one note, with
// its files, or for the whole journal. Ended, never deleted, so the history is kept.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema({
  patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
  federation: { type: ObjectId, ref: 'Federation', required: true },
  note: ObjectId, // The first version of the note. Empty for the whole journal.
  everyone: { type: Boolean, required: true }, // Every doctor except the one who registered it
  users: [{ type: ObjectId, ref: 'User' }], // Or only these
  wish: { type: String, required: true }, // Encrypted. How the patient said it
  addedAt: { type: Date, default: Date.now },
  addedBy: { type: ObjectId, ref: 'User', required: true },
  addedByName: { type: String, required: true },
  endedAt: Date,
  endedBy: { type: ObjectId, ref: 'User' },
  endedByName: String,
});

export const Block = mongoose.model('Block', schema);
