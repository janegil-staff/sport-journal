// apps/mobile/src/app/journal/sheet.js
// The emergency sheet: the most important things about the team on paper, for when there is no internet
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ChoosePatients } from '../../components/ChoosePatients';
import { ExportButtons } from '../../components/ExportButtons';
import { Loading } from '../../components/Loading';
import { Notice, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

export default function EmergencySheet() {
  const { t, language } = useLanguage();
  const { accessId } = useLocalSearchParams();
  const team = `/export/teams/${encodeURIComponent(accessId)}`;
  const { data, error } = useLoad(`${team}/patients`);
  // Everyone is chosen until the doctor changes it
  const [chosen, setChosen] = useState(null);
  if (!data) return <Loading error={error} />;

  const [{ patients }] = data;
  const all = patients.map(({ id }) => id);
  const ids = chosen ? all.filter((id) => chosen.includes(id)) : all;

  return (
    <Screen>
      <Text style={styles.help}>{t('SHEET_HELP')}</Text>
      <ChoosePatients title={t('SHEET_CHOOSE')} patients={patients} chosen={ids} onChange={setChosen} />
      <Notice>{t('SHEET_WARNING')}</Notice>
      <ExportButtons path={`${team}/emergency-sheet?patients=${ids.join(',')}&language=${language}`} disabled={!ids.length} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: 16, lineHeight: 22, color: colors.muted },
});
