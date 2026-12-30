// apps/api/src/controllers/exportController.js
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import { pdfTexts } from '../lib/pdfTexts.js';
import * as v from '../lib/validate.js';
import { AuditLog } from '../models/AuditLog.js';
import { Federation } from '../models/Federation.js';
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';
import { Patient } from '../models/Patient.js';
import { writeLog } from '../services/audit.js';
import { blockedJournals, stopIfAnyBlocked, viewFor } from '../services/blocks.js';
import { writeAccessLog, writeEmergencySheet, writeJournal } from '../services/journalPdf.js';
import { basisOf, findPatient, presentListed, presentPatient, scope } from '../services/patients.js';

const querySchema = z.object({
  purpose: z.enum(['PATIENT', 'TREATMENT', 'ARCHIVE']),
  language: z.enum(['no', 'en']).default('no'),
});

const sheetSchema = z.object({
  patients: z.string().transform((list) => [...new Set(list.split(','))]).pipe(z.array(v.id).min(1).max(100)),
  language: querySchema.shape.language,
});

async function prepare(req, action) {
  const { purpose, language } = v.parse(querySchema, req.query);
  const found = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  const { patient, access } = found;
  const view = await viewFor(patient._id, req.user);
  stopIfAnyBlocked(view);
  const { name: federation } = await Federation.findById(patient.federation);
  await writeLog({
    action,
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details: { purpose },
  });
  return { ...found, blocks: view.blocks, federation, purpose, by: req.user.name, texts: pdfTexts(language) };
}

// The PDF is sent while it is being made. If that fails, the connection is cut,
// so nobody gets a document that looks complete but isn't.
async function send(res, name, write) {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}.pdf"` });
  try {
    await write();
  } catch (error) {
    console.error('Export failed', error.name);
    res.destroy();
  }
}

// GET /export/patients/:id/journal
export async function journal(req, res) {
  const { patient, access, ...options } = await prepare(req, 'JOURNAL_EXPORTED');
  const [items, allNotes, files] = await Promise.all([
    Item.find({ patient: patient._id }).sort({ addedAt: 1 }),
    Note.find({ patient: patient._id }).sort({ version: -1 }),
    File.find({ patient: patient._id, draft: null }).sort({ addedAt: 1 }),
  ]);
  const byRoot = Map.groupBy(allNotes, ({ root }) => String(root));
  const notes = [...byRoot.values()].sort(([a], [b]) => b.consultationAt - a.consultationAt);

  await send(res, 'journal', () =>
    writeJournal(res, { ...options, person: presentPatient(patient, access), teams: patient.teams, items, notes, files })
  );
}

// GET /export/patients/:id/access-log
export async function accessLog(req, res) {
  const { patient, access, blocks, ...options } = await prepare(req, 'ACCESS_LOG_EXPORTED');
  const entries = AuditLog.find({ $or: [{ patient: patient._id }, { 'details.patients': String(patient._id) }] })
    .sort({ seq: -1 })
    .lean()
    .cursor();
  await send(res, 'access-log', () => writeAccessLog(res, { ...options, patient, entries }));
}

// The access the doctor uses for the team. It must be active and include export.
function teamAccess(req) {
  const id = v.parse(v.id, req.params.accessId);
  const access = req.accesses.find((own) => own.id === id);
  if (!access) throw new HttpError(403, 'NO_ACCESS');
  return access;
}

const logTeam = (req, access, action, patients) =>
  writeLog({
    action,
    actor: req.user,
    federation: access.federation,
    basis: basisOf(access),
    details: { patients: patients.map(({ _id }) => _id) },
  });

// GET /export/teams/:accessId/patients  To choose who is going
export async function teamPatients(req, res) {
  const access = teamAccess(req);
  const patients = await Patient.find(scope([access])).sort({ nameKey: 1 });
  if (patients.length) await logTeam(req, access, 'PATIENTS_LISTED', patients);
  res.json({ patients: patients.map((patient) => presentListed(patient, [access])) });
}

// GET /export/teams/:accessId/emergency-sheet?patients=id,id
export async function emergencySheet(req, res) {
  const { patients: ids, language } = v.parse(sheetSchema, req.query);
  const access = teamAccess(req);
  const patients = await Patient.find({ $and: [{ _id: { $in: ids } }, scope([access])] }).sort({ nameKey: 1 });
  // Never a sheet that is missing somebody without saying so
  if (patients.length !== ids.length) throw new HttpError(404, 'NOT_FOUND');

  const [{ name: federation }, items, blocked] = await Promise.all([
    Federation.findById(access.federation),
    Item.find({ patient: { $in: ids }, type: { $in: ['CAVE', 'MEDICATION'] }, endedAt: null }).sort({ addedAt: 1 }),
    blockedJournals(ids),
  ]);
  const people = patients.map((patient) => ({
    patient,
    items: items.filter((item) => item.patient.equals(patient._id)),
    blocked: blocked.has(patient.id),
  }));
  await logTeam(req, access, 'EMERGENCY_SHEET_EXPORTED', patients);
  await send(res, 'emergency-sheet', () =>
    writeEmergencySheet(res, {
      team: access.team,
      event: access.event,
      federation,
      people,
      by: req.user.name,
      texts: pdfTexts(language),
    })
  );
}
