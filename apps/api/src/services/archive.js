// apps/api/src/services/archive.js
// Journals for another business or the national archive: one PDF/A for each patient and a list.
import { PassThrough } from 'node:stream';
import { ZipFile } from 'yazl';
import { decrypt } from '../lib/crypto.js';
import { AuditLog } from '../models/AuditLog.js';
import { Block } from '../models/Block.js';
import { Deletion } from '../models/Deletion.js';
import { Draft } from '../models/Draft.js';
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { User } from '../models/User.js';
import { writeJournal } from './journalPdf.js';

export async function loadJournal(patient) {
  const [items, allNotes, files] = await Promise.all([
    Item.find({ patient }).sort({ addedAt: 1 }),
    Note.find({ patient }).sort({ version: -1 }),
    File.find({ patient, draft: null }).sort({ addedAt: 1 }),
  ]);
  const byRoot = Map.groupBy(allNotes, ({ root }) => String(root));
  const notes = [...byRoot.values()].sort(([a], [b]) => b.consultationAt - a.consultationAt);
  return { items, notes, files };
}

// Text that starts like a formula would be run by a spreadsheet
const cell = (value) => `"${String(value ?? '').replace(/^[=+\-@\t]/, "'$&").replaceAll('"', '""')}"`;

// people: [{ patient, person }]. One journal is made at a time, so a large team doesn't fill the memory.
export async function writeArchive(output, { people, federation, by, texts }) {
  const { t, day, time } = texts;
  const zip = new ZipFile();
  const done = new Promise((resolve, reject) => {
    zip.on('error', reject);
    output.on('finish', resolve).on('close', resolve).on('error', reject);
  });
  zip.outputStream.pipe(output);

  const rows = [[t('ARCHIVE_FILE'), t('NAME'), t('BIRTH_DATE'), t('ID_NUMBER'), t('NOTES'), t('ARCHIVE_LAST')]];
  for (const [index, { patient, person }] of people.entries()) {
    const name = `${String(index + 1).padStart(4, '0')}.pdf`;
    const latest = await Note.findOne({ patient: patient._id }).sort({ signedAt: -1 });
    const count = (await Note.distinct('root', { patient: patient._id })).length;
    rows.push([name, person.name, day(person.birthDate), person.idNumber, count, latest ? time(latest.signedAt) : '']);
    zip.addReadStreamLazy(name, { compress: false }, (ready) => {
      const stream = new PassThrough();
      ready(null, stream);
      Promise.all([loadJournal(patient._id), Block.find({ patient: patient._id, endedAt: null }).sort({ addedAt: 1 })])
        .then(([journal, blocks]) =>
          writeJournal(stream, { ...journal, blocks, person, teams: patient.teams, federation, by, purpose: 'ARCHIVE', texts })
        )
        // A package that is missing something must not look complete
        .catch((error) => zip.emit('error', error));
    });
  }
  // The mark at the start makes Excel show Norwegian letters
  const list = `\uFEFF${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
  zip.addBuffer(Buffer.from(list), `${t('ARCHIVE_LIST')}.csv`);
  zip.end();
  await done;
}

const newest = async (Model, filter, field) => (await Model.findOne(filter).sort({ [field]: -1 }))?.[field];

// When anything in the journal last changed
export async function lastChange(patient) {
  const own = { patient: patient._id };
  const times = await Promise.all([
    newest(Note, own, 'signedAt'),
    newest(File, { ...own, draft: null }, 'addedAt'),
    newest(Item, own, 'addedAt'),
    newest(Item, { ...own, endedAt: { $ne: null } }, 'endedAt'),
    newest(Block, own, 'addedAt'),
    newest(Block, { ...own, endedAt: { $ne: null } }, 'endedAt'),
    newest(Deletion, own, 'at'),
  ]);
  return new Date(Math.max(patient.updatedAt, ...times.filter(Boolean)));
}

// Whether the newest archive file has everything that is in the journal now
export async function isArchived(patient) {
  const made = await AuditLog.findOne({ action: 'ARCHIVE_EXPORTED', 'details.patients': String(patient._id) })
    .sort({ seq: -1 })
    .lean();
  return Boolean(made && made.at > (await lastChange(patient)));
}

// The doctors who have started on a note without signing it
export async function draftAuthors(patient) {
  const authors = await Draft.distinct('author', { patient });
  return (await User.find({ _id: { $in: authors } }, 'name').sort({ name: 1 })).map(({ name }) => name);
}

export const presentHandover = ({ _id, person, recipient, at, byName }) => ({
  id: String(_id),
  ...JSON.parse(decrypt(person)),
  recipient: decrypt(recipient),
  at,
  byName,
});
