// apps/api/src/models/Passkey.js
// The public half of a passkey. The private half never leaves the person's own devices.
import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  credentialId: { type: String, required: true, unique: true },
  publicKey: { type: Buffer, required: true },
  counter: { type: Number, required: true },
  transports: [String],
  // True when the passkey is shared between the person's devices, as in iCloud Keychain
  synced: { type: Boolean, required: true },
  device: { type: String, required: true }, // For recognising it in the list, for example iPhone
  createdAt: { type: Date, default: Date.now },
  lastUsedAt: Date,
});

export const Passkey = mongoose.model('Passkey', schema);
