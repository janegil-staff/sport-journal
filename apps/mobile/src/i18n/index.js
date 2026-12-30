// src/i18n/index.js
import { createContext, useContext, useState } from 'react';
import { getLocales } from 'expo-localization';
import en from './locales/en.json';
import no from './locales/no.json';
import { loadLanguage, saveLanguage } from './storage';

const dictionaries = { no, en };

export const languages = [
  { code: 'no', label: 'Norsk' },
  { code: 'en', label: 'English' },
];

function initialLanguage() {
  const saved = loadLanguage();
  if (dictionaries[saved]) return saved;
  const device = getLocales()[0]?.languageCode;
  return ['no', 'nb', 'nn'].includes(device) ? 'no' : 'en';
}

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(initialLanguage);

  function setLanguage(code) {
    setLanguageState(code);
    saveLanguage(code);
  }

  // t('HOME_WELCOME', { name }) fills in {name}
  function t(key, values = {}) {
    const text = dictionaries[language][key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
  }

  // '2027-01-18' becomes 18.01.2027 in Norwegian and 18/01/2027 in English
  function formatDate(isoDate) {
    const [year, month, day] = isoDate.split('-');
    return [day, month, year].join(language === 'no' ? '.' : '/');
  }

  // Date and time where the phone is
  function formatDateTime(value) {
    const date = new Date(value);
    const pad = (number) => String(number).padStart(2, '0');
    const day = [pad(date.getDate()), pad(date.getMonth() + 1), date.getFullYear()].join(language === 'no' ? '.' : '/');
    return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, formatDate, formatDateTime }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext);
