// apps/api/src/services/invite.js
import { config } from '../config.js';
import { createToken, hashToken } from '../lib/crypto.js';
import { mailer } from './mail.js';

export function createInvite() {
  const token = createToken();
  return {
    token,
    fields: { inviteHash: hashToken(token), inviteExpiresAt: new Date(Date.now() + config.inviteMs) },
  };
}

// Returns false if the email could not be sent. The admin can then send a new one.
export async function sendInvite(user, token) {
  // After # the token stays in the browser and never ends up in server logs
  const link = `${config.adminUrl}/activate#${token}`;
  const text = `Hei ${user.name},

Du er invitert til SportJournal. Åpne lenken for å velge passord og sette opp innlogging med engangskode. Du trenger en autentiseringsapp på telefonen.

${link}

Lenken er personlig, virker i 72 timer og skal ikke deles med noen.

--

Hi ${user.name},

You are invited to SportJournal. Open the link above to choose a password and set up sign-in with a one-time code. You need an authenticator app on your phone.

The link is personal, works for 72 hours and must not be shared with anyone.
`;
  try {
    await mailer.send({ to: user.email, subject: 'Invitasjon til SportJournal / Invitation to SportJournal', text });
    return true;
  } catch (error) {
    console.error('Could not send invitation:', error.message);
    return false;
  }
}
