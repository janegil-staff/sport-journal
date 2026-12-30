// apps/api/src/services/invite.js
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { createToken, hashToken } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { Challenge } from '../models/Challenge.js';
import { Passkey } from '../models/Passkey.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { writeLog } from './audit.js';
import { mailer } from './mail.js';

// Tied to the invitation, so a code never fits another link
const hashSetupCode = (inviteHash, code) =>
  createHmac('sha256', config.setupCodeKey).update(`${inviteHash}:${code}`).digest('hex');

// The token is emailed to the person. The setup code goes to the administrator, who gives
// it to them by phone or in person. Both are needed, so neither the mailbox nor the
// administrator is enough alone.
export function createInvite() {
  const token = createToken();
  const setupCode = String(randomInt(100_000_000)).padStart(8, '0');
  const inviteHash = hashToken(token);
  return {
    token,
    setupCode,
    fields: {
      inviteHash,
      inviteExpiresAt: new Date(Date.now() + config.inviteMs),
      setupCodeHash: hashSetupCode(inviteHash, setupCode),
      setupAttempts: 0,
    },
  };
}

// Finds the invited person if both the link and the setup code are right.
// The attempt is counted before the code is checked, so guesses at the same moment all count.
export async function findInvited(token, setupCode) {
  const invitation = { inviteHash: hashToken(token), active: false };
  const user = await User.findOneAndUpdate(
    {
      ...invitation,
      inviteExpiresAt: { $gt: new Date() },
      setupCodeHash: { $type: 'string' }, // Invitations from before setup codes no longer work
      setupAttempts: { $lt: config.maxSetupAttempts },
    },
    { $inc: { setupAttempts: 1 } }
  ).select('+totpSecret +setupCodeHash');
  if (!user) throw new HttpError(401, 'INVALID_INVITE');

  const given = Buffer.from(hashSetupCode(invitation.inviteHash, setupCode));
  if (!timingSafeEqual(given, Buffer.from(user.setupCodeHash))) {
    for (const federation of user.federations) {
      await writeLog({ action: 'ACTIVATION_FAILED', federation, details: { user: user._id, name: user.name } });
    }
    throw new HttpError(401, 'INVALID_SETUP_CODE');
  }
  await User.updateOne({ _id: user._id, ...invitation }, { $inc: { setupAttempts: -1 } });
  return user;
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
  const codeText =
    'Du trenger også en oppsettkode på 8 sifre. Den får du av administratoren på telefon eller ansikt til ansikt, aldri på e-post.';
  const codeTextEnglish =
    'You also need an 8-digit setup code. The administrator gives it to you by phone or in person, never by email.';
  const invitation = `Hei ${user.name},

Du er invitert til SportJournal. Åpne lenken for å velge passord og sette opp innlogging med engangskode. Du trenger en autentiseringsapp på telefonen.${where}

${link}

${codeText}

Lenken er personlig, virker i 72 timer og skal ikke deles med noen.

--

Hi ${user.name},

You are invited to SportJournal. Open the link above to choose a password and set up sign-in with a one-time code. You need an authenticator app on your phone.${whereEnglish}

${codeTextEnglish}

The link is personal, works for 72 hours and must not be shared with anyone.
`;
  const newSignIn = `Hei ${user.name},

Innloggingen din til SportJournal er nullstilt. Åpne lenken for å velge nytt passord og koble til en autentiseringsapp på nytt. Slett gjerne den gamle SportJournal-oppføringen i autentiseringsappen.

${link}

${codeText}

Lenken er personlig, virker i 72 timer og skal ikke deles med noen. Har du ikke bedt om dette, kontakt administratoren i særforbundet.

--

Hi ${user.name},

Your sign-in to SportJournal has been reset. Open the link above to choose a new password and connect an authenticator app again. You can delete the old SportJournal entry in your authenticator app.

${codeTextEnglish}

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

// Removes the password, the authenticator app and the passkeys, ends every open sign-in, and emails a
// new link to the person. Accesses, drafts and notes are not changed.
// Returns null if the account isn't active, otherwise { inviteSent, setupCode }.
export async function resetSignIn(user, actor) {
  // The person has one account, so every federation they work for can see that it happened
  for (const federation of user.federations) {
    await writeLog({ action: 'SIGN_IN_RESET', actor, federation, details: { user: user._id, name: user.name } });
  }
  const { token, setupCode, fields } = createInvite();
  const result = await User.updateOne(
    { _id: user._id, active: true },
    {
      $set: { ...fields, active: false, failedLogins: 0, lastTotpStep: 0 },
      $unset: { passwordHash: 1, totpSecret: 1, lockedUntil: 1 },
    }
  );
  if (result.modifiedCount !== 1) return null;
  await Passkey.deleteMany({ user: user._id });
  await Session.deleteMany({ user: user._id });
  await Challenge.deleteMany({ user: user._id });
  return { inviteSent: await sendInvite(user, token, { reset: true }), setupCode };
}
