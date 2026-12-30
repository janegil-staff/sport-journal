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
