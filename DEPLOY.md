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

## Not ready for real patients

This setup has no backups, an open database address and no data processing agreements. Real
patients need a new server with new keys, the restricted database user from
`create-db-user.js`, tested backups, and the ROS and DPIA in place.
