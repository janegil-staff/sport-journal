// apps/mobile/src/lib/exportFile.js
// To print or share, the phone needs a real file. It is kept in a temporary folder that is
// emptied when the doctor leaves the export page, and when the app starts.
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { API_URL } from '../config';

const folder = () => new Directory(Paths.cache, 'exports');

export function deleteExports() {
  if (Platform.OS === 'web') return;
  try {
    if (folder().exists) folder().delete();
  } catch {
    // Tried again the next time the app starts
  }
}

async function download(path, token) {
  deleteExports();
  folder().create({ intermediates: true, idempotent: true });
  const file = await File.downloadFileAsync(`${API_URL}${path}`, new File(folder(), 'SportJournal.pdf'), {
    headers: { Authorization: `Bearer ${token}` },
    idempotent: true,
  });
  return file.uri;
}

export async function printExport(path, token) {
  await Print.printAsync({ uri: await download(path, token) });
}

export async function shareExport(path, token) {
  const uri = await download(path, token);
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}

// In the browser
export async function saveExport(path, token) {
  const response = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error('Export failed');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'SportJournal.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
