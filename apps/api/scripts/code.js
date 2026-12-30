// apps/api/scripts/code.js
// Development only: prints the current two-factor code for a demo user
import { config } from '../src/config.js';
import { connect, disconnect } from '../src/db.js';
import { decrypt } from '../src/lib/crypto.js';
import { codeForStep, currentStep } from '../src/lib/totp.js';
import { User } from '../src/models/User.js';

if (process.env.NODE_ENV === 'production') throw new Error('Not available in production');

const email = process.argv[2] ?? 'lege@demo.no';
if (!email.endsWith('@demo.no')) throw new Error('Only for demo users');

await connect(config.mongoUri);
const user = await User.findOne({ email }).select('+totpSecret +lastTotpStep');
if (!user) {
  console.log('User not found. Run: npm run seed');
} else {
  // A code works once, so skip ahead if the current one is used
  const step = Math.max(currentStep(), user.lastTotpStep + 1);
  if (step > currentStep() + 1) console.log('Wait 30 seconds and try again');
  else console.log(codeForStep(decrypt(user.totpSecret), step));
}
await disconnect();
