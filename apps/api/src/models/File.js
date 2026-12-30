// apps/api/src/models/File.js
// The file itself is encrypted in storage. This is what the journal knows about it.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema({
  patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
  federation: { type: ObjectId, ref: 'Federation', required: true },
  draft: { type: ObjectId, index: true }, // Only the author sees it until the note is signed
  note: { type: ObjectId, index: true }, // The first version of the note it belongs to
  kind: { type: String, enum: ['IMAGE', 'PDF'], required: true },
  pages: { type: Number, required: true },
  info: { type: String, required: true }, // Encrypted caption and file name
  sha256: { type: String, required: true },
  path: { type: String, required: true },
  addedAt: { type: Date, default: Date.now },
  addedBy: { type: ObjectId, ref: 'User', required: true },
  addedByName: { type: String, required: true },
});

export const File = mongoose.model('File', schema);
