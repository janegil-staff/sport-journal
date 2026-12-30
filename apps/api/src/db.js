// apps/api/src/db.js
import mongoose from 'mongoose';
import './models/Access.js';
import './models/AuditLog.js';
import './models/Block.js';
import './models/Challenge.js';
import './models/Deletion.js';
import './models/Draft.js';
import './models/Federation.js';
import './models/File.js';
import './models/Item.js';
import './models/Note.js';
import './models/Override.js';
import './models/Passkey.js';
import './models/PasskeyChallenge.js';
import './models/Patient.js';
import './models/Session.js';
import './models/User.js';

mongoose.set('sanitizeFilter', false); // Filters use operators; input is checked with zod
mongoose.set('strictQuery', 'throw');

export async function connect(uri) {
  await mongoose.connect(uri);
  // The unique indexes must exist before the first request
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}

export const disconnect = () => mongoose.disconnect();
