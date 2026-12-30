// apps/mobile/src/lib/passkey.js
// Passkeys on iPhone and Android. The browser version of the app uses passkey.web.js.
import { Platform } from 'react-native';
import { Passkey } from 'react-native-passkey';
import { ApiError } from '../api/client';

// iPhone needs Codelab's Apple account, so passkeys are turned on there with
// EXPO_PUBLIC_IOS_PASSKEYS=1 in eas.json when APPLE_TEAM_ID is set in the API
const turnedOn = Platform.OS !== 'ios' || process.env.EXPO_PUBLIC_IOS_PASSKEYS === '1';
export const canUsePasskeys = turnedOn && Passkey.isSupported();

export const deviceName = Platform.select({ ios: Platform.isPad ? 'iPad' : 'iPhone', default: 'Android' });

// The phone's own errors, as codes the app has texts for
const codes = {
  UserCancelled: 'PASSKEY_CANCELLED',
  Aborted: 'PASSKEY_CANCELLED',
  TimedOut: 'PASSKEY_CANCELLED',
  NoCredentials: 'PASSKEY_NONE_HERE',
  CredentialAlreadyExists: 'PASSKEY_EXISTS',
  NoCreateOption: 'PASSKEY_NO_LOCK',
};

async function ask(action) {
  try {
    return await action();
  } catch (error) {
    if (__DEV__) console.warn('Passkey', error.error, error.message);
    throw new ApiError(codes[error.error] ?? 'PASSKEY_FAILED');
  }
}

// "Platform" keeps iPhone from also asking for a USB security key. On Android it makes no difference.
export const createPasskey = (options) => ask(() => Passkey.createPlatformKey(options));
export const getPasskey = (options) => ask(() => Passkey.getPlatformKey(options));
