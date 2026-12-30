// apps/api/src/lib/idNumber.js
// Norwegian fødselsnummer and D-nummer: DDMMYY, three individual digits, two control digits.
const FIRST = [3, 7, 6, 1, 8, 9, 4, 5, 2];
const SECOND = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

function controlDigit(digits, weights) {
  const sum = weights.reduce((total, weight, i) => total + weight * Number(digits[i]), 0);
  return (11 - (sum % 11)) % 11; // 10 means the number is never used
}

// Adds the control digits to nine digits, or returns null if the number can't exist
export function completeIdNumber(nine) {
  const first = controlDigit(nine, FIRST);
  if (first === 10) return null;
  const second = controlDigit(nine + first, SECOND);
  return second === 10 ? null : `${nine}${first}${second}`;
}

// Returns { day, month, year } with a two-digit year, or null if the number isn't valid
export function readIdNumber(value, { allowSynthetic = process.env.NODE_ENV !== 'production' || process.env.TEST_SERVER === '1' } = {}) {
  if (!/^\d{11}$/.test(value) || completeIdNumber(value.slice(0, 9)) !== value) return null;

  let day = Number(value.slice(0, 2));
  let month = Number(value.slice(2, 4));
  if (day > 40) day -= 40; // D-nummer
  if (allowSynthetic) {
    // Synthetic test numbers from Skatteetaten and NHN
    if (month > 80) month -= 80;
    else if (month > 65) month -= 65;
  }
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return { day, month, year: Number(value.slice(4, 6)) };
}

// Test numbers have 65 or 80 added to the month, so they never belong to a real person
export const isSynthetic = (value) => Number(value.slice(2, 4)) > 65;

export function matchesBirthDate(idNumber, birthDate) {
  const [year, month, day] = birthDate.split('-').map(Number);
  return idNumber.day === day && idNumber.month === month && idNumber.year === year % 100;
}
