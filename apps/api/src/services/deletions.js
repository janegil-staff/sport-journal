// apps/api/src/services/deletions.js
// The only place that deletes from the journal. Notes are otherwise never changed or deleted.
import { Block } from '../models/Block.js';
import { Draft } from '../models/Draft.js';
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { AuditLog } from '../models/AuditLog.js';
import { Override } from '../models/Override.js';
import { Patient } from '../models/Patient.js';
import { storage } from './storage.js';

const ids = (documents) => documents.map(({ _id }) => _id);

// What goes together: a note with every version and its files, or one file or item
export async function contentsOf(kind, entry) {
  if (kind === 'ITEM') return { notes: [], files: [], items: [entry] };
  if (kind === 'FILE') return { notes: [], files: [entry], items: [] };
  const [notes, files] = await Promise.all([Note.find({ root: entry.root }), File.find({ note: entry.root })]);
  return { notes, files, items: [] };
}

// Files first and the note last, so it can be tried again if something stops halfway
export async function deleteContents({ notes, files, items }) {
  for (const file of files) {
    await storage.remove(file.path);
    await File.deleteOne({ _id: file._id });
  }
  await Item.deleteMany({ _id: { $in: ids(items) } });
  // Goes around the model, which refuses to delete signed notes
  if (notes.length) await Note.collection.deleteMany({ _id: { $in: ids(notes) } });
}

// Everything in the journal, also files in drafts
export async function journalOf(patient) {
  const [notes, files, items] = await Promise.all([
    Note.find({ patient }),
    File.find({ patient }),
    Item.find({ patient }),
  ]);
  return { notes, files, items };
}

// The person last, so it can be tried again if something stops halfway. The access log and
// the records of what was deleted are kept.
export async function deletePatient(patient, contents) {
  await deleteContents(contents);
  await Draft.deleteMany({ patient });
  await Block.deleteMany({ patient });
  await Override.deleteMany({ patient });
  await Patient.deleteOne({ _id: patient });
}

export const contentIds = ({ notes, files, items }) => ({ notes: ids(notes), files: ids(files), items: ids(items) });

const DELETED = ['ENTRY_DELETED', 'PATIENT_DELETED', 'DELETION_REAPPLIED'];

// Every lawful deletion, from the log
export async function deletedEntries() {
  const entries = await AuditLog.find({ action: { $in: DELETED } }).sort({ seq: 1 }).lean();
  return entries.map(({ at, patient, federation, details }) => ({
    at,
    patient,
    federation,
    notes: details.notes ?? [],
    files: details.files ?? [],
    items: details.items ?? [],
    whole: details.whole ?? false, // The person too
  }));
}

// Signed notes the log knows about, that are gone without a lawful deletion
export async function missingNotes() {
  const gone = new Set((await deletedEntries()).flatMap(({ notes }) => notes.map(String)));
  const present = new Set((await Note.distinct('_id')).map(String));
  const here = (id) => present.has(String(id)) || gone.has(String(id));
  const missing = [];
  const corrections = new Map();
  for await (const { action, details } of AuditLog.find({ action: { $in: ['NOTE_SIGNED', 'NOTE_CORRECTED'] } }).lean().cursor()) {
    if (action === 'NOTE_SIGNED') {
      if (!here(details.note)) missing.push(String(details.note));
    } else {
      // Two corrections at the same moment are both logged, but only one is saved
      corrections.set(details.corrects, [...(corrections.get(details.corrects) ?? []), details.note]);
    }
  }
  for (const tried of corrections.values()) if (!tried.some(here)) missing.push(String(tried[0]));
  return [...new Set(missing)];
}
