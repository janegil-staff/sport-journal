// apps/api/src/lib/pdfTexts.js
import { readFileSync } from 'node:fs';

const load = (language) => JSON.parse(readFileSync(new URL(`../locales/pdf.${language}.json`, import.meta.url), 'utf8'));
const dictionaries = { no: load('no'), en: load('en') };

export function pdfTexts(language) {
  const formatter = new Intl.DateTimeFormat(language === 'no' ? 'nb-NO' : 'en-GB', {
    timeZone: 'Europe/Oslo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return {
    t: (key, values = {}) =>
      (dictionaries[language][key] ?? key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match),
    time: (value) => formatter.format(new Date(value)),
    day: (isoDate) => isoDate.split('-').reverse().join(language === 'no' ? '.' : '/'),
  };
}
