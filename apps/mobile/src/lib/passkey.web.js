// apps/mobile/src/lib/passkey.web.js
// The browser version runs on another address than the passkeys belong to, so it uses the password
export const canUsePasskeys = false;
export const deviceName = 'Web';
export const createPasskey = () => Promise.reject(new Error('Not supported'));
export const getPasskey = createPasskey;
