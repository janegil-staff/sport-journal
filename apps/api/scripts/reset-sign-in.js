// apps/api/scripts/reset-sign-in.js
// For administrators who have lost their phone or forgotten their password. Doctors are
// reset in the web admin. Make sure you know who is asking before you run it.
// Usage: npm run reset-sign-in --workspace api -- name@example.no
// In the console on the server: node scripts/reset-sign-in.js name@example.no
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import * as v from '../src/lib/validate.js';
import { User } from '../src/models/User.js';
import { resetSignIn } from '../src/services/invite.js';

const email = v.parse(v.email, process.argv[2]);
await connect(config.mongoUri);
const user = await User.findOne({ email });
if (!user) console.log('There is no user with that email.');
else {
  const result = await resetSignIn(user);
  if (!result) console.log("The account isn't active, so there is nothing to reset.");
  else {
    console.log(result.inviteSent ? `Reset. A new link is sent to ${email}` : 'Reset, but the email could not be sent.');
    console.log(`Setup code: ${result.setupCode}. Give it by phone or in person, never by email.`);
  }
}
await disconnect();
