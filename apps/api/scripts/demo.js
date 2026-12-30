// apps/api/scripts/demo.js
// Finds and deletes everything that belongs to the demo users
import { Access } from '../src/models/Access.js';
import { Block } from '../src/models/Block.js';
import { Challenge } from '../src/models/Challenge.js';
import { Deletion } from '../src/models/Deletion.js';
import { Draft } from '../src/models/Draft.js';
import { File } from '../src/models/File.js';
import { Item } from '../src/models/Item.js';
import { Note } from '../src/models/Note.js';
import { Override } from '../src/models/Override.js';
import { Passkey } from '../src/models/Passkey.js';
import { Patient } from '../src/models/Patient.js';
import { Session } from '../src/models/Session.js';
import { User } from '../src/models/User.js';
import { storage } from '../src/services/storage.js';

export const FEDERATION = 'Norges Volleyballforbund';
const EMAILS = ['lege@demo.no', 'admin@demo.no'];

// Demo patients are those a demo user registered, also while trying the app
export async function findDemo() {
  const users = await User.find({ email: { $in: EMAILS } }).distinct('_id');
  const patients = await Patient.find({ createdBy: { $in: users } }).distinct('_id');
  return { users, patients };
}

const draftsOf = ({ users, patients }) => ({ $or: [{ patient: { $in: patients } }, { author: { $in: users } }] });

async function filesOf(demo) {
  const drafts = await Draft.find(draftsOf(demo)).distinct('_id');
  return { $or: [{ patient: { $in: demo.patients } }, { draft: { $in: drafts } }] };
}

export async function countDemo(demo) {
  const inPatients = { patient: { $in: demo.patients } };
  return {
    users: demo.users.length,
    accesses: await Access.countDocuments({ user: { $in: demo.users } }),
    patients: demo.patients.length,
    items: await Item.countDocuments(inPatients),
    notes: await Note.countDocuments(inPatients),
    drafts: await Draft.countDocuments(draftsOf(demo)),
    files: await File.countDocuments(await filesOf(demo)),
    notesByOthers: await Note.countDocuments({ ...inPatients, author: { $nin: demo.users } }),
  };
}

// The users go last, because everything else is found through them.
// If something stops halfway, it can be run again.
export async function deleteDemo(demo) {
  const files = await filesOf(demo);
  for (const file of await File.find(files)) {
    await storage.remove(file.path);
    await File.deleteOne({ _id: file._id });
  }
  await Draft.deleteMany(draftsOf(demo));
  await Item.deleteMany({ patient: { $in: demo.patients } });
  // Goes around the model, which refuses to delete signed notes
  await Note.collection.deleteMany({ patient: { $in: demo.patients } });
  for (const model of [Block, Override, Deletion]) await model.deleteMany({ patient: { $in: demo.patients } });
  await Patient.deleteMany({ _id: { $in: demo.patients } });
  await Access.deleteMany({ user: { $in: demo.users } });
  await Passkey.deleteMany({ user: { $in: demo.users } });
  await Session.deleteMany({ user: { $in: demo.users } });
  await Challenge.deleteMany({ user: { $in: demo.users } });
  await User.deleteMany({ _id: { $in: demo.users } });
}
