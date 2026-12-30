// apps/api/src/models/Note.js
// Signed notes are never changed. A correction is a new version with the same root.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const text = { type: String, required: true };

const schema = new mongoose.Schema(
  {
    root: { type: ObjectId, required: true }, // The first version
    version: { type: Number, required: true },
    patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
    federation: { type: ObjectId, ref: 'Federation', required: true },

    // As they were when the note was signed
    author: { type: ObjectId, ref: 'User', required: true },
    authorName: text,
    authorHpr: text,
    federationName: text,
    team: text,
    event: text,

    consultationAt: { type: Date, required: true },
    signedAt: { type: Date, required: true },
    content: text, // Encrypted
    reason: String, // Encrypted. Why it was corrected
    files: {
      type: [{ _id: false, file: { type: ObjectId, ref: 'File' }, sha256: String }],
      default: undefined,
    },
    seal: text, // Keyed hash of everything above
  },
  { versionKey: false }
);
schema.index({ root: 1, version: 1 }, { unique: true });

schema.pre('save', function onlyNew() {
  if (!this.isNew) throw new Error('Signed notes cannot be changed');
});
schema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'findOneAndDelete',
    'replaceOne',
    'deleteOne',
    'deleteMany',
  ],
  () => {
    throw new Error('Signed notes cannot be changed');
  }
);

export const Note = mongoose.model('Note', schema);
