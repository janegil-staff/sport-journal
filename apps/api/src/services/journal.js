// apps/api/src/services/journal.js
import { createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { Note } from '../models/Note.js';

export const FIELDS = ['history', 'findings', 'assessment', 'plan', 'diagnosis', 'diagnosisCode'];

// Where the care was given, and how (pasientjournalforskriften § 5 b)
export const CONTACTS = ['IN_PERSON', 'VIDEO', 'PHONE'];

export const encryptJson = (value) => encrypt(JSON.stringify(value));
export const decryptJson = (value) => JSON.parse(decrypt(value));

function sealOf(note, content, reason) {
  const text = JSON.stringify([
    String(note._id),
    String(note.root),
    note.version,
    String(note.patient),
    String(note.federation),
    String(note.author),
    note.authorName,
    note.authorHpr,
    note.federationName,
    note.team,
    note.event,
    note.consultationAt.toISOString(),
    note.signedAt.toISOString(),
    FIELDS.map((field) => content[field]),
    reason ?? null,
    // Only when there are files, so notes signed before files existed stay valid
    ...(note.files?.length ? [note.files.map(({ file, sha256 }) => [String(file), sha256])] : []),
    // Only when filled in, for the same reason
    ...(content.place || content.contact ? [{ place: content.place, contact: content.contact }] : []),
  ]);
  return createHmac('sha256', config.noteKey).update(text).digest('hex');
}

// Makes a signed note, ready to save. The access must have its federation loaded.
export function buildNote({ id, patient, access, author, consultationAt, content, corrects, reason, files }) {
  const _id = id ?? new mongoose.Types.ObjectId();
  const note = new Note({
    _id,
    root: corrects?.root ?? _id,
    version: (corrects?.version ?? 0) + 1,
    patient: patient._id,
    federation: patient.federation,
    author: author._id,
    authorName: author.name,
    authorHpr: author.hprNumber,
    federationName: access.federation.name,
    team: access.team,
    event: access.event,
    consultationAt,
    signedAt: new Date(),
    content: encryptJson(content),
    reason: reason ? encrypt(reason) : undefined,
    files: files?.length ? files : undefined,
  });
  note.seal = sealOf(note, content, reason);
  return note;
}

export function openNote(note) {
  try {
    const content = decryptJson(note.content);
    const reason = note.reason ? decrypt(note.reason) : null;
    const intact = timingSafeEqual(Buffer.from(sealOf(note, content, reason)), Buffer.from(note.seal));
    return { content, reason, intact };
  } catch {
    // Damaged in the database
    return { content: Object.fromEntries(FIELDS.map((field) => [field, ''])), reason: null, intact: false };
  }
}

// files: the File documents that belong to the note
export function presentNote(note, files = []) {
  const { intact, ...opened } = openNote(note);
  const attached = (note.files ?? []).map(({ file, sha256 }) => files.find((f) => f._id.equals(file) && f.sha256 === sha256));
  return {
    id: String(note._id),
    patientId: String(note.patient),
    version: note.version,
    authorName: note.authorName,
    authorHpr: note.authorHpr,
    federation: note.federationName,
    team: note.team,
    event: note.event,
    consultationAt: note.consultationAt,
    signedAt: note.signedAt,
    ...opened,
    files: attached.filter(Boolean).map(presentFile),
    intact: intact && attached.every(Boolean),
  };
}

export function presentListedNote(note) {
  const { content, intact } = openNote(note);
  return {
    id: String(note._id),
    rootId: String(note.root),
    version: note.version,
    authorName: note.authorName,
    event: note.event,
    consultationAt: note.consultationAt,
    title: content.diagnosis || firstLine(content),
    diagnosisCode: content.diagnosisCode,
    intact,
  };
}

const firstLine = (content) =>
  [content.assessment, content.history, content.findings, content.plan].find(Boolean)?.split('\n')[0].slice(0, 80) ?? '';

export function presentDraft(draft) {
  return {
    id: String(draft._id),
    patientId: String(draft.patient),
    version: draft.__v,
    consultationAt: draft.consultationAt,
    updatedAt: draft.updatedAt,
    content: decryptJson(draft.content),
  };
}

// The person who signed or added it, or the doctor appointed by the data controller
export function mayDelete(kind, owner, user, rights) {
  const own = { NOTE: 'SIGN', FILE: 'ATTACH', ITEM: 'WRITE' }[kind];
  return rights.includes('RESPONSIBLE') || (owner.equals(user._id) && rights.includes(own));
}

export function presentFile(file) {
  return {
    id: String(file._id),
    patientId: String(file.patient),
    kind: file.kind,
    pages: file.pages,
    ...decryptJson(file.info),
    addedAt: file.addedAt,
    addedByName: file.addedByName,
  };
}

export function presentItem(item) {
  return {
    id: String(item._id),
    type: item.type,
    ...decryptJson(item.content),
    addedAt: item.addedAt,
    addedByName: item.addedByName,
    endedAt: item.endedAt ?? null,
  };
}
