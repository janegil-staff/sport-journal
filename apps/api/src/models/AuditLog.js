// apps/api/src/models/AuditLog.js
// Append-only. Always write through services/audit.js.
import mongoose from 'mongoose';

const { ObjectId, Mixed } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    seq: { type: Number, required: true, unique: true },
    at: { type: Date, required: true },
    action: { type: String, required: true },
    actor: ObjectId,
    actorName: String,
    federation: { type: ObjectId, index: true },
    patient: { type: ObjectId, index: true },
    basis: String, // Why the person had access
    details: Mixed,
    prevHash: { type: String, required: true },
    hash: { type: String, required: true },
  },
  { versionKey: false, minimize: false }
);

// For finding every entry about one patient, also searches that showed several
schema.index({ 'details.patients': 1 }, { sparse: true });

// For finding when the accesses were last reviewed
schema.index(
  { federation: 1, action: 1, seq: -1 },
  { partialFilterExpression: { action: 'ACCESS_REVIEWED' } }
);

const blocked = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'findOneAndDelete',
  'replaceOne',
  'deleteOne',
  'deleteMany',
];
schema.pre(blocked, () => {
  throw new Error('The access log is append-only');
});

export const AuditLog = mongoose.model('AuditLog', schema);
