// apps/api/src/models/User.js
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    role: { type: String, enum: ['doctor', 'admin'], required: true },
    // Admins have exactly one. Doctors can work for several.
    federations: [{ type: ObjectId, ref: 'Federation' }],

    hprNumber: String,
    hprVerifiedAt: Date,
    hprVerifiedBy: { type: ObjectId, ref: 'User' },

    // False until the person has chosen a password and set up two-factor
    active: { type: Boolean, default: false },
    inviteHash: { type: String, select: false },
    inviteExpiresAt: { type: Date, select: false },
    // The setup code is given by phone or in person, so the emailed link is not enough alone
    setupCodeHash: { type: String, select: false },
    setupAttempts: { type: Number, default: 0, select: false },

    passwordHash: { type: String, select: false },
    totpSecret: { type: String, select: false }, // encrypted
    lastTotpStep: { type: Number, default: 0, select: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', schema);
