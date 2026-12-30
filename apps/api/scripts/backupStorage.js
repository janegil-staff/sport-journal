// apps/api/scripts/backupStorage.js
// Where backups are kept. Only the backup job gets these keys, never the API,
// so someone who breaks into the API can't delete the backups.
import { folderStorage, spacesStorage } from '../src/services/storage.js';

export function backupStorage() {
  const { BACKUP_FOLDER, BACKUP_ENDPOINT, BACKUP_BUCKET, BACKUP_KEY, BACKUP_SECRET, SPACES_BUCKET } = process.env;
  if (BACKUP_FOLDER) return folderStorage(BACKUP_FOLDER); // Development only
  if (!BACKUP_ENDPOINT || !BACKUP_BUCKET || !BACKUP_KEY || !BACKUP_SECRET) {
    throw new Error('Set BACKUP_ENDPOINT, BACKUP_BUCKET, BACKUP_KEY and BACKUP_SECRET');
  }
  if (BACKUP_BUCKET === SPACES_BUCKET) throw new Error('The backup must be in another bucket than the files');
  return spacesStorage({
    endpoint: BACKUP_ENDPOINT.replace(/\/$/, ''),
    bucket: BACKUP_BUCKET,
    key: BACKUP_KEY,
    secret: BACKUP_SECRET,
  });
}
