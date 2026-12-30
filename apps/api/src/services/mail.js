// apps/api/src/services/mail.js
import { config } from '../config.js';

async function sendWithResend({ to, subject, text }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.mailFrom, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}`);
}

async function printInTerminal({ to, subject, text }) {
  console.log(`\n--- Email to ${to}: ${subject}\n${text}\n---\n`);
}

// An object, so tests can replace send
export const mailer = { send: config.resendApiKey ? sendWithResend : printInTerminal };

// So the person finds out if somebody else did it. The passkey is kept even if this fails.
export async function sendPasskeyAdded(user, device) {
  const text = `Hei ${user.name},

En ny passkey er lagt til på kontoen din i SportJournal (${device}). Var det ikke deg, kontakt administratoren i særforbundet med en gang.

--

Hi ${user.name},

A new passkey was added to your SportJournal account (${device}). If this wasn't you, contact the administrator in your federation right away.
`;
  try {
    await mailer.send({ to: user.email, subject: 'Ny passkey i SportJournal / New passkey in SportJournal', text });
  } catch (error) {
    console.error('Could not send the passkey notice:', error.message);
  }
}
