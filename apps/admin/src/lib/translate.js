// apps/admin/src/lib/translate.js
// Used on both the server and in the browser
import en from '@/locales/en.json';
import no from '@/locales/no.json';

const dictionaries = { no, en };

export const languages = [
  { code: 'no', label: 'Norsk' },
  { code: 'en', label: 'English' },
];

export const isLanguage = (code) => Object.hasOwn(dictionaries, code ?? '');

export function createTexts(language) {
  const locale = language === 'no' ? 'nb-NO' : 'en-GB';
  return {
    language,
    t(key, values = {}) {
      const text = dictionaries[language][key] ?? key;
      return text.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
    },
    // '2027-01-18' becomes 18.01.2027 in Norwegian and 18/01/2027 in English
    date(isoDate) {
      return isoDate.split('-').reverse().join(language === 'no' ? '.' : '/');
    },
    time(value) {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Oslo',
      }).format(new Date(value));
    },
  };
}
