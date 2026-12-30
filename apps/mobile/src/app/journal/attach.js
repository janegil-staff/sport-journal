// apps/mobile/src/app/journal/attach.js
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import { Camera } from '../../components/Camera';
import { Button, Card, Field, Notice, Screen } from '../../components/ui';
import { useApi } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { pickImage, pickPdf } from '../../lib/pickFile';
import { colors, radius } from '../../theme';

export default function Attach() {
  const { t } = useLanguage();
  const { patientId, draftId } = useLocalSearchParams();
  const api = useApi();
  const [camera, setCamera] = useState(false);
  const [file, setFile] = useState(null);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function pick(picker) {
    setCamera(false);
    setError(null);
    try {
      setFile(await picker());
    } catch (e) {
      setError(e);
    }
  }

  async function save() {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      await api(`/journal/patients/${encodeURIComponent(patientId)}/files`, {
        method: 'POST',
        body: { data: file.data, name: file.name.slice(0, 200), caption: caption.trim(), draftId },
      });
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/patients/[id]', params: { id: patientId } });
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  }

  if (!file) {
    return (
      <Screen>
        {camera ? (
          <Camera
            onPhoto={(photo) => {
              setCamera(false);
              setFile(photo);
            }}
            onError={setError}
          />
        ) : (
          <Button
            title={t('FILE_CAMERA')}
            onPress={() => {
              setError(null);
              setCamera(true);
            }}
          />
        )}
        <Button title={t('FILE_CHOOSE_IMAGE')} variant="secondary" onPress={() => pick(pickImage)} />
        <Button title={t('FILE_CHOOSE_PDF')} variant="secondary" onPress={() => pick(pickPdf)} />
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
        <Text style={styles.muted}>{t('FILE_PRIVATE')}</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        {file.uri ? (
          <Image source={{ uri: file.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel={t('FILE_IMAGE')} />
        ) : (
          <Text style={styles.name}>{file.name || t('FILE_DOCUMENT')}</Text>
        )}
        <Field
          label={t('FILE_CAPTION')}
          hint={t('FILE_CAPTION_HINT')}
          value={caption}
          onChangeText={setCaption}
          maxLength={200}
        />
      </Card>
      {draftId ? null : <Text style={styles.muted}>{t('FILE_PERMANENT')}</Text>}
      {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
      <Button title={t('FILE_SAVE')} onPress={save} loading={saving} />
      <Button title={t('FILE_CHOOSE_ANOTHER')} variant="secondary" disabled={saving} onPress={() => setFile(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { width: '100%', height: 320, borderRadius: radius, backgroundColor: colors.background },
  name: { fontSize: 17, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
