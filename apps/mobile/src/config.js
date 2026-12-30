// apps/mobile/src/config.js
import { Platform } from 'react-native';
import Constants from 'expo-constants';

export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

// In development the API runs on the same computer as Expo, so a phone
// on the same Wi-Fi finds it without any setup.
function developmentUrl() {
  if (!__DEV__) return '';
  const host = Platform.OS === 'web' ? window.location.hostname : Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:4000` : '';
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL || developmentUrl();

// Sign out after this long without activity
export const INACTIVITY_MS = 5 * 60 * 1000;
