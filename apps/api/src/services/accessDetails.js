// apps/api/src/services/accessDetails.js
// For the patient's access log: which notes, files and other information an entry is about
// (pasientjournalloven § 22 a). By type and date, never what they say.
import { File } from '../models/File.js';
import { Item } from '../models/Item.js';
import { Note } from '../models/Note.js';

const LIMIT = 20;
const PATIENT_FIELDS = {
  name: 'NAME',
  birthDate: 'BIRTH_DATE',
  idNumber: 'ID_NUMBER',
  club: 'CLUB',
  phone: 'PHONE',
  email: 'EMAIL',
  guardian: 'GUARDIAN',
  regularDoctor: 'REGULAR_DOCTOR',
};

const byId = (documents) => new Map(documents.map((document) => [String(document._id), document]));

export async function accessDetails(patient, { t, time }) {
  const [notes, files, items] = await Promise.all([
    Note.find({ patient }, 'root version consultationAt').lean(),
    File.find({ patient }, 'kind addedAt').lean(),
    Item.find({ patient }, 'type addedAt').lean(),
  ]).then((lists) => lists.map(byId));

  // "Notes: 14.03.2027 10:00, ...". What has been deleted since is counted, so nothing is hidden.
  function list(label, dates, gone) {
    if (!dates.length && !gone) return [];
    const sorted = [...dates].sort((a, b) => a - b);
    const shown =
      sorted.length > LIMIT
        ? [t('LOG_MANY', { count: sorted.length, from: time(sorted[0]), to: time(sorted.at(-1)) })]
        : sorted.map(time);
    if (gone) shown.push(t('LOG_GONE', { count: gone }));
    return [`${label}: ${shown.join('; ')}`];
  }

  function find(ids, documents) {
    const unique = [...new Set(ids.filter(Boolean).map(String))];
    const found = unique.map((id) => documents.get(id)).filter(Boolean);
    return { found, gone: unique.length - found.length };
  }

  return function describe({ details }) {
    if (!details) return [];
    const lines = [];

    const note = find([details.note, ...(details.notes ?? [])], notes);
    // Several versions of one note are shown as one
    const newest = new Map();
    for (const version of note.found) {
      const root = String(version.root);
      if (!newest.has(root) || newest.get(root).version < version.version) newest.set(root, version);
    }
    lines.push(...list(t('NOTES'), [...newest.values()].map(({ consultationAt }) => consultationAt), note.gone));

    const item = find([details.item, ...(details.items ?? [])], items);
    for (const [type, group] of Map.groupBy(item.found, ({ type }) => type)) {
      lines.push(...list(t(type), group.map(({ addedAt }) => addedAt), 0));
    }
    lines.push(...list(t('LOG_ITEMS'), [], item.gone));

    const file = find([details.file, ...(details.files ?? [])], files);
    for (const [kind, group] of Map.groupBy(file.found, ({ kind }) => kind)) {
      lines.push(...list(t(`FILE_${kind}`), group.map(({ addedAt }) => addedAt), 0));
    }
    lines.push(...list(t('FILES'), [], file.gone));
    if (details.page) lines.push(t('PAGE', { page: details.page }));

    const fields = (details.fields ?? []).map((field) => PATIENT_FIELDS[field]).filter(Boolean);
    if (fields.length) lines.push(fields.map((field) => t(field)).join(', '));
    return lines;
  };
}
