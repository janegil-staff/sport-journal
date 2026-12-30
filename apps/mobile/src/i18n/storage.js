// src/i18n/storage.js
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEY = 'language';

export function loadLanguage() {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveLanguage(value) {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, value);
    else SecureStore.setItem(KEY, value);
  } catch {
    // The choice still applies until the app restarts
  }
}
