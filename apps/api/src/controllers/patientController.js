// apps/api/src/controllers/patientController.js
import { z } from 'zod';
import { config } from '../config.js';
import { todayInOslo } from '../lib/dates.js';
import { HttpError } from '../lib/errors.js';
import { isSynthetic, matchesBirthDate, readIdNumber } from '../lib/idNumber.js';
import * as v from '../lib/validate.js';
import { Patient } from '../models/Patient.js';
import { writeLog } from '../services/audit.js';
import {
  accessFor,
  basisOf,
  findPatient,
  hashIdNumber,
  idNumberFields,
  nameKey,
  presentListed,
  presentPatient,
  rightsFor,
  scope,
} from '../services/patients.js';

const LIMIT = 50;
const escapeRegExp = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Empty fields from the form are stored as nothing
const optional = (schema) => z.literal('').transform(() => undefined).or(schema).optional();
const phone = z.string().trim().regex(/^\+?[\d ()-]{5,25}$/);

const patientFields = {
  name: v.text,
  birthDate: v.text,
  idNumber: optional(z.string()),
  club: optional(v.text),
  phone: optional(phone),
  email: optional(v.email),
  guardian: z
    .object({
      name: optional(v.text),
      relation: optional(v.text),
      phone: optional(phone),
      email: optional(v.email),
    })
    .default({}),
  // Left out by older versions of the app. What is stored is then kept.
  regularDoctor: z
    .object({ name: optional(v.text), office: optional(v.text), phone: optional(phone) })
    .optional(),
  confirmDuplicate: z.boolean().default(false),
};

function checkPerson({ birthDate, idNumber }) {
  if (!v.date.safeParse(birthDate).success || birthDate < '1900-01-01' || birthDate > todayInOslo()) {
    throw new HttpError(400, 'INVALID_BIRTHDATE');
  }
  if (!idNumber) return;
  const parsed = readIdNumber(idNumber);
  if (!parsed) throw new HttpError(400, 'INVALID_ID_NUMBER');
  if (config.testServer && !isSynthetic(idNumber)) throw new HttpError(400, 'ONLY_TEST_NUMBERS');
  if (!matchesBirthDate(parsed, birthDate)) throw new HttpError(400, 'ID_BIRTHDATE_MISMATCH');
}

async function checkDuplicates({ body, federation, accesses, ownId }) {
  const others = { federation, _id: { $ne: ownId } };

  if (body.idNumber) {
    const same = await Patient.findOne({ ...others, idNumberHash: hashIdNumber(body.idNumber) });
    if (same) {
      if (!accessFor(same, accesses)) throw new HttpError(409, 'DUPLICATE_OTHER_TEAM');
      throw new HttpError(409, 'DUPLICATE', { patients: [presentListed(same, accesses)] });
    }
  }

  if (body.confirmDuplicate) return;
  // Only among patients the doctor can see, so it doesn't reveal anything about others
  const similar = await Patient.find({
    $and: [{ ...others, nameKey: nameKey(body.name), birthDate: body.birthDate }, scope(accesses)],
  }).limit(5);
  if (similar.length) {
    throw new HttpError(409, 'POSSIBLE_DUPLICATE', {
      patients: similar.map((patient) => presentListed(patient, accesses)),
    });
  }
}

// Two doctors can register the same person at the same moment
async function save(patient) {
  try {
    await patient.save();
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'DUPLICATE', { patients: [] });
    if (error.name === 'VersionError') throw new HttpError(409, 'PATIENT_CHANGED');
    throw error;
  }
}

function personFields({ name, birthDate, club, phone: number, email, guardian, regularDoctor }) {
  return {
    name,
    nameKey: nameKey(name),
    birthDate,
    club,
    phone: number,
    email,
    guardian,
    ...(regularDoctor && { regularDoctor }),
  };
}

// POST /patients/search  A POST, so names and numbers never end up in web server logs
export async function search(req, res) {
  const { query } = v.parse(z.object({ query: z.string().max(200).default('') }), req.body);
  const digits = query.replace(/\s/g, '');
  const conditions = [scope(req.accesses)];

  if (/^\d{11}$/.test(digits)) {
    conditions.push({ idNumberHash: hashIdNumber(digits) });
  } else {
    const words = nameKey(query).split(' ').filter(Boolean);
    conditions.push(...words.map((word) => ({ nameKey: new RegExp(`(^| )${escapeRegExp(word)}`) })));
  }

  const found = await Patient.find({ $and: conditions }).sort({ nameKey: 1 }).limit(LIMIT + 1);
  const patients = found.slice(0, LIMIT);

  // One entry for each access that was used, with the patients that were shown
  for (const access of req.accesses) {
    const shown = patients.filter((patient) => accessFor(patient, req.accesses) === access);
    if (!shown.length) continue;
    await writeLog({
      action: 'PATIENTS_LISTED',
      actor: req.user,
      federation: access.federation,
      basis: basisOf(access),
      details: { patients: shown.map((patient) => patient._id) },
    });
  }
  res.json({
    patients: patients.map((patient) => presentListed(patient, req.accesses)),
    more: found.length > LIMIT,
  });
}

// GET /patients/:id
export async function show(req, res) {
  const { patient, access } = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  await writeLog({
    action: 'PATIENT_OPENED',
    actor: req.user,
    federation: patient.federation,
    patient: patient._id,
    basis: basisOf(access),
    details: { shown: ['person', 'contact'] },
  });
  res.json({ patient: presentPatient(patient, access, rightsFor(patient, req.accesses)) });
}

// POST /patients
export async function create(req, res) {
  const body = v.parse(z.object({ accessId: v.id, ...patientFields }), req.body);
  const access = req.accesses.find(({ id }) => id === body.accessId);
  if (!access) throw new HttpError(403, 'NO_ACCESS');
  checkPerson(body);
  await checkDuplicates({ body, federation: access.federation, accesses: req.accesses });

  const patient = new Patient({
    ...personFields(body),
    ...idNumberFields(body.idNumber),
    federation: access.federation,
    teams: [access.team],
    createdBy: req.user._id,
  });
  await writeLog({
    action: 'PATIENT_CREATED',
    actor: req.user,
    federation: access.federation,
    patient: patient._id,
    basis: basisOf(access),
  });
  await save(patient);
  res.status(201).json({ patient: presentPatient(patient, access) });
}

// PUT /patients/:id
export async function update(req, res) {
  const body = v.parse(z.object({ version: z.number().int().min(0), ...patientFields }), req.body);
  const { patient, access } = await findPatient(v.parse(v.id, req.params.id), req.accesses);
  if (patient.__v !== body.version) throw new HttpError(409, 'PATIENT_CHANGED');
  checkPerson(body);
  await checkDuplicates({ body, federation: patient.federation, accesses: req.accesses, ownId: patient._id });

  const before = presentPatient(patient, access);
  patient.set(personFields(body));
  if ((body.idNumber ?? '') !== before.idNumber) patient.set(idNumberFields(body.idNumber));
  const after = presentPatient(patient, access);

  // The log says which fields changed, not the values
  const changed = Object.keys(after).filter((key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]));
  if (changed.length) {
    await writeLog({
      action: 'PATIENT_UPDATED',
      actor: req.user,
      federation: patient.federation,
      patient: patient._id,
      basis: basisOf(access),
      details: { fields: changed },
    });
    patient.increment();
    await save(patient);
  }
  res.json({ patient: presentPatient(patient, access) });
}
