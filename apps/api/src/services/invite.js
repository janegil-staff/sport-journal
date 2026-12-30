// apps/api/src/services/invite.js
import { config } from '../config.js';
import { createToken, hashToken } from '../lib/crypto.js';
import { Challenge } from '../models/Challenge.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { writeLog } from './audit.js';
import { mailer } from './mail.js';

export function createInvite() {
  const token = createToken();
  return {
    token,
    fields: { inviteHash: hashToken(token), inviteExpiresAt: new Date(Date.now() + config.inviteMs) },
  };
}

// Returns false if the email could not be sent. The admin can then send a new one.
export async function sendInvite(user, token, { reset = false } = {}) {
  // After # the token stays in the browser and never ends up in server logs
  const link = `${config.adminUrl}/activate#${token}`;
  const doctor = user.role === 'doctor';
  const where = doctor
    ? ' Installer SportJournal-appen først, og åpne lenken på samme telefon.'
    : '';
  const whereEnglish = doctor ? ' Install the SportJournal app first, and open the link on the same phone.' : '';
  const invitation = `Hei ${user.name},

Du er invitert til SportJournal. Åpne lenken for å velge passord og sette opp innlogging med engangskode. Du trenger en autentiseringsapp på telefonen.${where}

${link}

Lenken er personlig, virker i 72 timer og skal ikke deles med noen.

--

Hi ${user.name},

You are invited to SportJournal. Open the link above to choose a password and set up sign-in with a one-time code. You need an authenticator app on your phone.${whereEnglish}

The link is personal, works for 72 hours and must not be shared with anyone.
`;
  const newSignIn = `Hei ${user.name},

Innloggingen din til SportJournal er nullstilt. Åpne lenken for å velge nytt passord og koble til en autentiseringsapp på nytt. Slett gjerne den gamle SportJournal-oppføringen i autentiseringsappen.

${link}

Lenken er personlig, virker i 72 timer og skal ikke deles med noen. Har du ikke bedt om dette, kontakt administratoren i særforbundet.

--

Hi ${user.name},

Your sign-in to SportJournal has been reset. Open the link above to choose a new password and connect an authenticator app again. You can delete the old SportJournal entry in your authenticator app.

The link is personal, works for 72 hours and must not be shared with anyone. If you didn't ask for this, contact the administrator in your federation.
`;
  const message = reset
    ? { subject: 'Ny innlogging til SportJournal / New sign-in to SportJournal', text: newSignIn }
    : { subject: 'Invitasjon til SportJournal / Invitation to SportJournal', text: invitation };
  try {
    await mailer.send({ to: user.email, ...message });
    return true;
  } catch (error) {
    console.error('Could not send invitation:', error.message);
    return false;
  }
}

// Removes the password and the authenticator app, ends every open sign-in, and emails a
// new link to the person. Accesses, drafts and notes are not changed.
// Returns null if the account isn't active, otherwise whether the email was sent.
export async function resetSignIn(user, actor) {
  // The person has one account, so every federation they work for can see that it happened
  for (const federation of user.federations) {
    await writeLog({ action: 'SIGN_IN_RESET', actor, federation, details: { user: user._id, name: user.name } });
  }
  const { token, fields } = createInvite();
  const result = await User.updateOne(
    { _id: user._id, active: true },
    {
      $set: { ...fields, active: false, failedLogins: 0, lastTotpStep: 0 },
      $unset: { passwordHash: 1, totpSecret: 1, lockedUntil: 1 },
    }
  );
  if (result.modifiedCount !== 1) return null;
  await Session.deleteMany({ user: user._id });
  await Challenge.deleteMany({ user: user._id });
  return sendInvite(user, token, { reset: true });
}
