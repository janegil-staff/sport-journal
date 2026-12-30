// apps/api/src/lib/passwords.js
export const MIN_PASSWORD = 8;

// Refused also with numbers and signs around them, like Sommer2026!
const COMMON = new Set(
  `password passord passwort qwerty qwertyuiop asdfgh asdfghjkl letmein welcome velkommen hello iloveyou
   admin administrator demo test testing user bruker lege doctor doktor sport journal sportjournal sportmedlog
   medisin landslaget volleyball volley handball håndball fotball football basketball norge norway oslo bergen
   sommer vinter høst vår summer winter spring autumn januar februar mars april mai juni juli august september
   oktober november desember mandag tirsdag onsdag torsdag fredag lørdag søndag dragon monkey abc abcd`
    .split(/\s+/)
);

const simplify = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[0@$3!1](?=\p{L})/gu, (sign) => ({ 0: 'o', '@': 'a', $: 's', 3: 'e', '!': 'i', 1: 'i' })[sign]);

export function isEasyToGuess(password, { name, email }) {
  const plain = password.normalize('NFKC').toLowerCase();
  if (new Set(plain).size < 4) return true; // aaaaaaaa, 12121212

  const lettersOf = (text) => text.replace(/[^\p{L}]/gu, '');
  for (const letters of [lettersOf(plain), lettersOf(simplify(plain))]) {
    if (letters.length < 2 || COMMON.has(letters)) return true; // Only numbers, or one common word
  }

  const own = [...name.toLowerCase().split(/\s+/), email.split('@')[0].toLowerCase()];
  return own.some((part) => part.length >= 4 && plain.includes(part));
}
