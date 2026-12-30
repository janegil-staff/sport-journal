// apps/api/src/models/PasskeyChallenge.js
// What a passkey has to sign. Works once, and only for what it was made for.
import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  challenge: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Only when adding a passkey
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

export const PasskeyChallenge = mongoose.model('PasskeyChallenge', schema);
