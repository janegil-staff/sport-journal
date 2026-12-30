// apps/admin/src/components/TextsProvider.js
'use client';

import { createContext, useContext, useMemo } from 'react';
import { createTexts } from '@/lib/translate';

const TextsContext = createContext(null);

export function TextsProvider({ language, children }) {
  const texts = useMemo(() => createTexts(language), [language]);
  return <TextsContext value={texts}>{children}</TextsContext>;
}

export const useTexts = () => useContext(TextsContext);
