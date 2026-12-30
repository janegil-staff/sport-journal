// apps/api/src/services/patients.js
import { createHmac } from 'node:crypto';
import { config } from '../config.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { Patient } from '../models/Patient.js';

export const nameKey = (name) => name.normalize('NFC').toLowerCase().replace(/[\s-]+/g, ' ').trim();

export const hashIdNumber = (value) => createHmac('sha256', config.idNumberKey).update(value).digest('hex');

export function idNumberFields(value) {
  if (!value) return { idNumber: undefined, idNumberHash: undefined };
  return { idNumber: encrypt(value), idNumberHash: hashIdNumber(value) };
}

// Limits every query to the teams the doctor has active access to
export function scope(accesses) {
  return { $or: accesses.map(({ federation, team }) => ({ federation, teams: team })) };
}

// The access that lets the doctor see this patient. Written to the log as the basis.
export function accessFor(patient, accesses) {
  return accesses.find(
    ({ federation, team }) => federation.equals(patient.federation) && patient.teams.includes(team)
  );
}

// Finds a patient the doctor may see, and the access that allows it.
// Same answer whether the patient doesn't exist or belongs to another team.
export async function findPatient(patientId, accesses) {
  const patient = await Patient.findOne({ $and: [{ _id: patientId }, scope(accesses)] });
  if (!patient) throw new HttpError(404, 'NOT_FOUND');
  return { patient, access: accessFor(patient, accesses) };
}

// A doctor can have several accesses to the same team, with different rights
export function rightsFor(patient, accesses) {
  const own = accesses.filter(
    ({ federation, team }) => federation.equals(patient.federation) && patient.teams.includes(team)
  );
  return [...new Set(own.flatMap(({ rights }) => rights))];
}

// Appointed for every team the patient belongs to
export const isResponsible = (patient, accesses) =>
  patient.teams.every((team) =>
    accesses.some(
      (access) =>
        access.federation.equals(patient.federation) && access.team === team && access.rights.includes('RESPONSIBLE')
    )
  );

// An empty journal can also be deleted by the doctor who registered the patient
export const mayDeleteEmpty = (patient, user, accesses) =>
  isResponsible(patient, accesses) ||
  (patient.createdBy.equals(user._id) && rightsFor(patient, accesses).includes('WRITE'));

export const basisOf = (access) => `${access.team}, ${access.event}`;

export function presentListed(patient, accesses) {
  return {
    id: String(patient._id),
    name: patient.name,
    birthDate: patient.birthDate,
    team: accessFor(patient, accesses).team,
    club: patient.club ?? null,
  };
}

export function presentPatient(patient, access, rights = access.rights) {
  const { guardian, regularDoctor } = patient;
  return {
    id: String(patient._id),
    version: patient.__v,
    team: access.team,
    name: patient.name,
    birthDate: patient.birthDate,
    idNumber: patient.idNumber ? decrypt(patient.idNumber) : '',
    club: patient.club ?? '',
    phone: patient.phone ?? '',
    email: patient.email ?? '',
    guardian: {
      name: guardian?.name ?? '',
      relation: guardian?.relation ?? '',
      phone: guardian?.phone ?? '',
      email: guardian?.email ?? '',
    },
    regularDoctor: {
      name: regularDoctor?.name ?? '',
      office: regularDoctor?.office ?? '',
      phone: regularDoctor?.phone ?? '',
    },
    canEdit: rights.includes('WRITE'),
  };
}
