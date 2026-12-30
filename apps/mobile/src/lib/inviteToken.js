// apps/mobile/src/lib/inviteToken.js
// Finds the token in a pasted invitation link, or returns null
export function inviteToken(text) {
  return text.match(/activate(?:#|\?token=)([\w-]{20,})/)?.[1] ?? null;
}
