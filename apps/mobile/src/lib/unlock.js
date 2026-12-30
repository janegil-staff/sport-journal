// apps/mobile/src/lib/unlock.js
// Asks the phone for fingerprint, Face ID or the screen lock. The phone does the check itself,
// so SportJournal never sees or stores the fingerprint or face.
import * as LocalAuthentication from 'expo-local-authentication';

// A phone without a screen lock can't tell who is holding it
export async function canUnlock() {
  const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
  return level !== LocalAuthentication.SecurityLevel.NONE;
}

const cancelled = ['user_cancel', 'system_cancel', 'app_cancel'];

// 'OK', 'CANCELLED' or 'FAILED'
export async function askToUnlock({ message, cancel }) {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: message,
      cancelLabel: cancel,
      biometricsSecurityLevel: 'strong',
    });
    if (result.success) return 'OK';
    return cancelled.includes(result.error) ? 'CANCELLED' : 'FAILED';
  } catch {
    return 'FAILED';
  }
}
