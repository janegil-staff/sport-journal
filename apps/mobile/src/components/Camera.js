// apps/mobile/src/components/Camera.js
// The app's own camera. Unlike the phone's camera app, it never saves to the photo gallery.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLanguage } from '../i18n';
import { takePhoto } from '../lib/pickFile';
import { radius, space } from '../theme';
import { Button, Notice } from './ui';

export function Camera({ onPhoto, onError }) {
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const [taking, setTaking] = useState(false);
  const camera = useRef(null);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
    // Ask once, when the camera is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permission?.status]);

  async function take() {
    setTaking(true);
    try {
      onPhoto(await takePhoto(camera.current));
    } catch (error) {
      onError(error);
      setTaking(false);
    }
  }

  if (missing) return <Notice tone="danger">{t('FILE_CAMERA_MISSING')}</Notice>;
  if (!permission) return null;
  if (!permission.granted) return <Notice>{t('FILE_CAMERA_DENIED')}</Notice>;
  return (
    <View style={{ gap: space.sm }}>
      <CameraView
        ref={camera}
        style={styles.camera}
        facing="back"
        onCameraReady={() => setReady(true)}
        onMountError={() => setMissing(true)}
      />
      <Button title={t('FILE_TAKE')} onPress={take} loading={taking} disabled={!ready} />
    </View>
  );
}

const styles = StyleSheet.create({
  camera: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius, overflow: 'hidden' },
});
