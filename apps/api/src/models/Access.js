// apps/api/src/models/Access.js
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// RESPONSIBLE: appointed by the data controller to correct, delete and end blocks for
// doctors who can't do it themselves (pasientjournalforskriften § 15)
export const RIGHTS = ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT', 'RESPONSIBLE'];

const schema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true, index: true },
    federation: { type: ObjectId, ref: 'Federation', required: true, index: true },
    team: { type: String, required: true },
    event: { type: String, required: true },
    from: { type: String, required: true }, // YYYY-MM-DD, included
    to: { type: String, required: true }, // YYYY-MM-DD, included
    rights: { type: [{ type: String, enum: RIGHTS }], required: true },
    grantedBy: { type: ObjectId, ref: 'User', required: true },
    revokedAt: Date,
    revokedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const Access = mongoose.model('Access', schema);
