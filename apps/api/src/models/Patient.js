// apps/api/src/models/Patient.js
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    // Each federation has its own, separate register
    federation: { type: ObjectId, ref: 'Federation', required: true },
    teams: { type: [String], required: true },

    name: { type: String, required: true },
    nameKey: { type: String, required: true }, // For searching
    birthDate: { type: String, required: true }, // YYYY-MM-DD
    idNumber: String, // Encrypted
    idNumberHash: String, // Keyed hash, for exact search and duplicate check

    club: String,
    phone: String,
    email: String,
    guardian: {
      name: String,
      relation: String,
      phone: String,
      email: String,
    },
    // The regular doctor (fastlege), for the follow-up at home
    regularDoctor: {
      name: String,
      office: String,
      phone: String,
    },
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, optimisticConcurrency: true }
);

schema.index(
  { federation: 1, idNumberHash: 1 },
  { unique: true, partialFilterExpression: { idNumberHash: { $type: 'string' } } }
);
schema.index({ federation: 1, teams: 1, nameKey: 1 });

export const Patient = mongoose.model('Patient', schema);
