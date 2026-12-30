// apps/mobile/src/lib/pickFile.js
// Each function returns { data, name, uri, kind }, or null if the doctor cancels.
// Copies that the phone makes along the way are deleted at once.
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

const MAX_BYTES = 15 * 1024 * 1024;

const imageUri = (data) => `data:image/jpeg;base64,${data}`;

function deleteCopy(uri) {
  if (Platform.OS === 'web' || !uri?.startsWith('file:')) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone
  }
}

function checked(file) {
  if (file.data.length * 0.75 > MAX_BYTES) throw Object.assign(new Error(), { code: 'FILE_TOO_LARGE' });
  return file;
}

// Some browsers include "data:image/jpeg;base64," in front
const onlyData = (base64) => base64.slice(base64.indexOf(',') + 1);

export async function takePhoto(camera) {
  const picture = await camera.takePictureAsync({ base64: true, exif: false, quality: 0.85 });
  deleteCopy(picture.uri);
  const data = onlyData(picture.base64);
  return checked({ data, name: '', uri: imageUri(data), kind: 'IMAGE' });
}

export async function pickImage() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    base64: true,
    exif: false,
    quality: 0.85,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return null;
  const [asset] = result.assets;
  deleteCopy(asset.uri);
  const data = onlyData(asset.base64);
  return checked({ data, name: asset.fileName ?? '', uri: imageUri(data), kind: 'IMAGE' });
}

export async function pickPdf() {
  const web = Platform.OS === 'web';
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', base64: web });
  if (result.canceled) return null;
  const [asset] = result.assets;
  try {
    if (asset.size > MAX_BYTES) throw Object.assign(new Error(), { code: 'FILE_TOO_LARGE' });
    const data = web ? onlyData(asset.base64 ?? asset.uri) : await new File(asset.uri).base64();
    return checked({ data, name: asset.name, uri: null, kind: 'PDF' });
  } finally {
    deleteCopy(asset.uri);
  }
}
