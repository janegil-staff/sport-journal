// apps/mobile/src/lib/unlock.web.js
// A browser can't ask for this, so there the person is signed out instead
export const canUnlock = async () => false;
export const askToUnlock = async () => 'FAILED';
