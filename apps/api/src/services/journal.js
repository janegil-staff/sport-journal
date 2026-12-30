// apps/api/src/services/journal.js
import { createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { Note } from '../models/Note.js';

export const FIELDS = ['history', 'findings', 'assessment', 'plan', 'diagnosis', 'diagnosisCode'];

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
  ]);
  return createHmac('sha256', config.noteKey).update(text).digest('hex');
}

// Makes a signed note, ready to save. The access must have its federation loaded.
export function buildNote({ id, patient, access, author, consultationAt, content, corrects, reason }) {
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

export function presentNote(note) {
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
    ...openNote(note),
  };
}

export function presentListedNote(note) {
  const { content, intact } = openNote(note);
  return {
    id: String(note._id),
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
