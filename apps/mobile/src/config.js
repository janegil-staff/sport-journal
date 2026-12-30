// apps/mobile/src/config.js
import { Platform } from 'react-native';
import Constants from 'expo-constants';

// In development the API runs on the same computer as Expo, so a phone
// on the same Wi-Fi finds it without any setup.
function developmentUrl() {
  if (!__DEV__) return '';
  const host = Platform.OS === 'web' ? window.location.hostname : Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:4000` : '';
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL || "https://monkfish-app-kzawi.ondigitalocean.app";

// Sign out after this long without activity
export const INACTIVITY_MS = 5 * 60 * 1000;

// INACTIVITY_MS locks the app. A phone without a screen lock, and the browser, sign out instead.
// Sign out after this long, also when locked. The API ends the session at the same time.
export const LOCKED_MS = 30 * 60 * 1000;
