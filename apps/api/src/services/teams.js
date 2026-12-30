// apps/api/src/services/teams.js
// Teams are written as text. "U20 landslaget" and "U20-landslaget" must be the same
// team, or a doctor wouldn't see their patients, so spelling variants are matched here.
import { Access } from '../models/Access.js';
import { Patient } from '../models/Patient.js';

const teamKey = (name) => name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export async function teamsIn(federationId) {
  const [fromAccess, fromPatients] = await Promise.all([
    Access.distinct('team', { federation: federationId }),
    Patient.distinct('teams', { federation: federationId }),
  ]);
  return [...new Set([...fromAccess, ...fromPatients])].sort((a, b) => a.localeCompare(b, 'nb'));
}

export async function matchTeam(federationId, name) {
  const teams = await teamsIn(federationId);
  return teams.find((team) => teamKey(team) === teamKey(name)) ?? name;
}
