// apps/api/src/models/Draft.js
// An unsigned note. Only its author can see it.
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    patient: { type: ObjectId, ref: 'Patient', required: true },
    author: { type: ObjectId, ref: 'User', required: true },
    consultationAt: { type: Date, required: true },
    content: { type: String, required: true }, // Encrypted
  },
  { timestamps: true, optimisticConcurrency: true }
);
schema.index({ patient: 1, author: 1 });

export const Draft = mongoose.model('Draft', schema);
