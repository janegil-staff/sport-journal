// apps/mobile/src/lib/dates.js

// '14.03.2008', '14/3/2008' and '14 03 2008' become '2008-03-14'. Returns null if it isn't a date.
export function parseDate(text) {
  const match = text.trim().match(/^(\d{1,2})[./\- ](\d{1,2})[./\- ](\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

// Suggests the date of birth from a fødselsnummer or D-nummer. The API does the real check.
export function birthDateFromIdNumber(idNumber) {
  if (!/^\d{11}$/.test(idNumber)) return null;
  const day = Number(idNumber.slice(0, 2)) % 40;
  let month = Number(idNumber.slice(2, 4));
  if (month > 80) month -= 80; // Synthetic test numbers
  else if (month > 65) month -= 65;
  const year = Number(idNumber.slice(4, 6));
  const individual = Number(idNumber.slice(6, 9));

  let century = 1900;
  if (individual >= 500 && year < 40) century = 2000;
  else if (individual >= 500 && individual < 750 && year >= 54) century = 1800;
  return parseDate(`${day}.${month}.${century + year}`);
}
