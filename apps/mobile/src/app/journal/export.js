// apps/mobile/src/app/journal/export.js
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { Button, Choice, Notice, Screen } from '../../components/ui';
import { useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { deleteExports, printExport, saveExport, shareExport } from '../../lib/exportFile';
import { colors } from '../../theme';

export default function Export() {
  const { t, language } = useLanguage();
  const { patientId } = useLocalSearchParams();
  const { session } = useSession();
  const [content, setContent] = useState('journal');
  const [purpose, setPurpose] = useState('PATIENT');
  const [working, setWorking] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => deleteExports, []);

  async function run(name, action) {
    if (working) return;
    setFailed(false);
    setWorking(name);
    try {
      const path = `/export/patients/${encodeURIComponent(patientId)}/${content}?purpose=${purpose}&language=${language}`;
      await action(path, session.token);
    } catch (error) {
      // Closing the print window on iOS is not an error
      if (!/did not complete/i.test(error?.message ?? '')) setFailed(true);
    } finally {
      setWorking(null);
    }
  }

  return (
    <Screen>
      <Choice
        label={t('EXPORT_WHAT')}
        value={content}
        onChange={setContent}
        options={[
          { value: 'journal', label: t('EXPORT_JOURNAL') },
          { value: 'access-log', label: t('EXPORT_LOG') },
        ]}
      />
      <Text style={styles.help}>{t(content === 'journal' ? 'EXPORT_JOURNAL_HELP' : 'EXPORT_LOG_HELP')}</Text>
      <Choice
        label={t('EXPORT_PURPOSE')}
        value={purpose}
        onChange={setPurpose}
        options={['PATIENT', 'TREATMENT', 'ARCHIVE'].map((value) => ({ value, label: t(`EXPORT_PURPOSE_${value}`) }))}
      />
      <Notice>{t('EXPORT_WARNING')}</Notice>
      {failed ? <Notice tone="danger">{t('ERROR_EXPORT_FAILED')}</Notice> : null}
      {Platform.OS === 'web' ? (
        <Button title={t('EXPORT_DOWNLOAD')} loading={working === 'save'} onPress={() => run('save', saveExport)} />
      ) : (
        <>
          <Button
            title={t('EXPORT_PRINT')}
            loading={working === 'print'}
            disabled={!!working}
            onPress={() => run('print', printExport)}
          />
          <Button
            title={t('EXPORT_SHARE')}
            variant="secondary"
            loading={working === 'share'}
            disabled={!!working}
            onPress={() => run('share', shareExport)}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
