# Online test version

For trying SportJournal with **made-up patients only**. The test server refuses real
fødselsnummer and shows a warning on every page.

| Part | Where |
|---|---|
| API (`apps/api`) | DigitalOcean App Platform, Amsterdam |
| Photos and documents | DigitalOcean Spaces, Amsterdam |
| Database | MongoDB Atlas, a free cluster in the EU |
| Web admin (`apps/admin`) | Vercel, Stockholm |
| App (`apps/mobile`) | EAS Build and TestFlight |

## 1. Make the settings

Push the code to a **private** GitHub repository, then:

    npm run deploy-files

This makes the `deploy` folder with new keys. It is not in git. Save `ENCRYPTION_KEY` and
`AUDIT_KEY` in a password manager: without them, the stored data can't be read or checked.

## 2. Database

In MongoDB Atlas, make a free cluster in an EU region and a database user with a long password.
App Platform has no fixed address, so allow access from anywhere (`0.0.0.0/0`) for this test.
Put the address in `MONGODB_URI`, with the database name before the question mark:

    mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/sportjournal?retryWrites=true&w=majority

## 3. Files

In DigitalOcean, make a Space in Amsterdam (AMS3) with file listing restricted, and an access key
for that Space. Fill in `SPACES_BUCKET`, `SPACES_KEY` and `SPACES_SECRET`.

## 4. Email

Fill in `RESEND_API_KEY` and `MAIL_FROM`, with an address on a domain that is verified in Resend.
Or remove both. Then invitations are printed in the API's log instead, where anyone with access
to the log can use them.

## 5. API

Leave `ADMIN_URL` for now, and start the API:

    doctl apps create --spec deploy/digitalocean.yaml

When it is running, open `https://YOUR-API.ondigitalocean.app/health`. It should say `{"ok":true}`.

## 6. Web admin

In Vercel, import the repository and set **Root Directory** to `apps/admin`. Fill in the API's
address in `deploy/vercel.env` and add both lines as environment variables.

Then put the address of the web admin in `ADMIN_URL` in DigitalOcean. It is used in invitations.

## 7. First users

Open the console of the API in DigitalOcean, and choose one:

    node scripts/seed.js                                              # demo users and patients
    node scripts/create-admin.js "Full Name" name@example.no "Norges Volleyballforbund"

## 8. The app

Put the API's address in `apps/mobile/eas.json`, then:

    cd apps/mobile
    npx eas-cli@latest build --profile test --platform ios

Upload the file with Transporter and share it through TestFlight.

## Passkeys

On iPhone the button is hidden until the Team ID is in place. Then add
`"EXPO_PUBLIC_IOS_PASSKEYS": "1"` to the profile's `env` in `apps/mobile/eas.json`.

Sign-in with Face ID, fingerprint or screen lock. The web admin needs no extra settings. For the
apps, Apple and Google must see that the app and the web admin's address belong together.

1. Find the **Apple Team ID**, 10 letters and numbers, at developer.apple.com under Membership.
2. Find the **SHA-256 fingerprint** of the Android key. From `apps/mobile`, choose the `apk` profile in:

       npx eas-cli@latest credentials --platform android

3. Add both to the API in DigitalOcean, and deploy:

       APPLE_TEAM_ID=ABCDE12345
       APPLE_APP_ID=com.qup.sportjournal.test
       ANDROID_CERT_SHA256=AB:CD:EF:...

   `APPLE_APP_ID` is only for the test app, which is built from a personal Apple account. It must
   be the same as `IOS_BUNDLE_ID` in `apps/mobile/eas.json`. Production uses Codelab's own account
   and leaves both out.

   Google Play signs with its own key. When the app is there, add that fingerprint too, after a comma.
4. Check that `ADMIN_URL` in DigitalOcean and `PASSKEY_DOMAIN` in `apps/mobile/eas.json` are the same
   address, the last one without `https://`.
5. Open these two on the web admin's address. They must show the Team ID and the fingerprint:

       /.well-known/apple-app-site-association
       /.well-known/assetlinks.json

6. **Then** build the apps. The phones read the files when the app is installed and keep them for a
   while, so if a passkey is refused after a change, delete the app and install it again.

A passkey belongs to one address. When the web admin moves, everyone must add their passkeys again.
Password and one-time code still work, so nobody is locked out.

## Not for real patients

Real patients need the production setup in `PRODUCTION.md`: a new server with new keys, a closed
database, backups that are tested, and the ROS and DPIA in place.
