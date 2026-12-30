# Production

For **real patients**. Everything here is new and separate from the test server: database, files,
keys and web addresses. Never copy data or keys from the test server.

| Part | Where |
|---|---|
| API and nightly backup | DigitalOcean App Platform, Amsterdam |
| Photos and documents | DigitalOcean Spaces, Amsterdam |
| Backups | DigitalOcean Spaces, Frankfurt, with its own key |
| Database | MongoDB Atlas, a dedicated cluster (M10 or larger) in the EU |
| Web admin | Vercel, Stockholm, as its own project |
| App | EAS Build, the `production` profile |

## 0. Before you start

- [ ] It is decided who the data controller is
- [ ] Data processing agreements with DigitalOcean, MongoDB, Vercel, Resend and Expo
- [ ] ROS and DPIA are approved
- [ ] The domain is decided, for example `admin.sportjournal.no`
- [ ] Two people have access to the password manager with the keys

You can build and test the setup with made-up patients before this is done, but not open it.

## 1. Make the settings

    npm run deploy-files -- production

This makes `deploy/production/` with new keys. It is not in git.

**Save `ENCRYPTION_KEY` and `AUDIT_KEY` in a password manager now, where two people can get them.**
Without them neither the journals nor the backups can ever be opened. Never keep them in the same
place as the backups.

## 2. Database

1. Make a dedicated cluster in an EU region, and turn on Cloud Backup.
2. Make the restricted role with the Atlas CLI. Print the command and run it:

       npm run create-db-user --workspace api -- atlas

3. In Atlas, under Database Access, make the user `sportjournal_api` with a long random password
   and only the custom role `sportjournalApi`. The database itself then refuses to change
   signed notes, and to change or delete the access log. Notes can be deleted, because the law
   sometimes requires it, but the nightly backup reports a note that is gone without a deletion
   in the access log.
4. Fill in `MONGODB_URI`, with `/sportjournal` before the question mark.
5. Under Network Access, allow only your own address for now. Never `0.0.0.0/0`.

## 3. Files and backups

1. Make a private Space in Amsterdam (AMS3) for files, with its own key.
   Fill in `SPACES_BUCKET`, `SPACES_KEY` and `SPACES_SECRET`.
2. Make another private Space in Frankfurt (FRA1) for backups, with **another** key that only
   reaches that Space. Fill in `BACKUP_BUCKET`, `BACKUP_KEY` and `BACKUP_SECRET`.
3. Fill in `ALERT_EMAIL`: a mailbox someone reads every day.

## 4. Email

Verify the domain in Resend. Fill in `RESEND_API_KEY` and `MAIL_FROM`.

## 5. Check, and start the API

    npm run check-server -- production
    doctl apps create --spec deploy/production/digitalocean.yaml

The first start fails, because the database doesn't know the server yet. In DigitalOcean, find the
two dedicated egress addresses under Networking, add both to Network Access in Atlas, remove your
own address, and deploy again. `/health` should say `{"ok":true}`.

Dedicated egress is a paid feature. **Never remove `egress` from the settings**: the addresses are
then lost for good, and the API loses the database.

Production is not updated when you push. Test on the test server first, then deploy by hand.

## 6. Web admin and app

1. Import the repository in Vercel as a **new** project, with Root Directory `apps/admin`. Add the
   lines in `deploy/production/vercel.env` and your own domain.
2. Put the domain in `ADMIN_URL` in DigitalOcean.
3. Add the API's address to the `production` profile in `apps/mobile/eas.json`, as in `test`:

       "production": {
         "autoIncrement": true,
         "env": { "EXPO_PUBLIC_API_URL": "https://YOUR-PRODUCTION-API" }
       }

4. Make the first administrator in the API's console, and give the setup code by phone:

       node scripts/create-admin.js "Full Name" name@example.no "Norges Volleyballforbund"

Never run `seed.js` in production.

5. Set up passkeys as in `DEPLOY.md`, with the production address in `PASSKEY_DOMAIN`, before you
   build the apps.

## 7. Test the restore

Do this **before the first real patient**, and every six months. A backup that has never been
restored is only a hope.

1. Check in DigitalOcean that the `backup` job has run and says `Saved db/...`.
2. Make a new, empty database, locally or in Atlas. Never use the production database.
3. Make `deploy/production/restore.env` with:

       MONGODB_URI=        the empty database
       ENCRYPTION_KEY=     from the password manager, not from the server
       AUDIT_KEY=          from the password manager, not from the server
       FILES_FOLDER=/tmp/sportjournal-restore
       BACKUP_ENDPOINT=https://fra1.digitaloceanspaces.com
       BACKUP_BUCKET=
       BACKUP_KEY=
       BACKUP_SECRET=

4. Restore and check:

       node --env-file=deploy/production/restore.env apps/api/scripts/restore.js latest

   It must say `OK` for the access log, the signed notes and the files.
5. Write down the date, how long it took and who did it, for the internal control.
6. Delete the database, `/tmp/sportjournal-restore` and `restore.env`. They hold real journals.

After a real loss, do the same into a new production database with the `SPACES_` settings filled in,
and then change `MONGODB_URI`. Everyone must sign in again.

## How the backup works

- Runs every night at 02:15 and keeps 35 days. Work since the last one can be lost. Atlas has its
  own, more frequent snapshots, so use those first when Atlas itself works.
- The database copy is encrypted. Photos and documents are copied once, still encrypted.
- `ALERT_EMAIL` gets an email if a backup fails or a file is damaged. If the job never starts,
  **nothing is sent**, so look at it once a week.
- What is deleted from the journal is gone from the backups after 35 days, photos included. If an
  older backup is restored, the deletions made since then are repeated.

## Still missing

- Each data controller must appoint a doctor who is responsible for the journals. Give that doctor
  the right "Appointed by the data controller" in the web admin.
- Ask Norsk helsearkiv whether the archive file (one PDF/A for each patient and a list) meets their
  requirements, before a federation stops. It has not been checked with an official PDF/A validator.
- The data controller must approve the routine for when the internet or the system is down
- An independent security test
