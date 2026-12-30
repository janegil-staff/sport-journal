// apps/mobile/src/app/journal/export.js
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ExportButtons } from '../../components/ExportButtons';
import { Choice, Notice, Screen } from '../../components/ui';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

export default function Export() {
  const { t, language } = useLanguage();
  const { patientId } = useLocalSearchParams();
  const [content, setContent] = useState('journal');
  const [purpose, setPurpose] = useState('PATIENT');
  const path = `/export/patients/${encodeURIComponent(patientId)}/${content}?purpose=${purpose}&language=${language}`;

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
      <ExportButtons path={path} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
