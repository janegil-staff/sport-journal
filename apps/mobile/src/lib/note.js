// apps/mobile/src/lib/note.js
import { parseDate } from './dates';

// How the doctor met the patient
export const contacts = ['IN_PERSON', 'VIDEO', 'PHONE'];

export const emptyContent = {
  contact: 'IN_PERSON',
  place: '',
  history: '',
  findings: '',
  assessment: '',
  plan: '',
  diagnosis: '',
  diagnosisCode: '',
};

const pad = (number) => String(number).padStart(2, '0');

export const timeText = (value) => {
  const date = new Date(value);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const isoDay = (value) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// Date and time where the phone is. Returns an ISO time, or null if it isn't valid.
export function parseDateTime(dayInput, timeInput) {
  const day = parseDate(dayInput);
  const time = timeInput.trim().match(/^(\d{1,2})[:.]?(\d{2})$/);
  if (!day || !time || Number(time[1]) > 23 || Number(time[2]) > 59) return null;
  return new Date(`${day}T${pad(time[1])}:${time[2]}:00`).toISOString();
}
