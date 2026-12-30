// apps/mobile/src/app/journal/sheet.js
// The emergency sheet: the most important things about the team on paper, for when there is no internet
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { CheckList } from '../../components/CheckList';
import { ExportButtons } from '../../components/ExportButtons';
import { Loading } from '../../components/Loading';
import { Button, Card, Notice, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

export default function EmergencySheet() {
  const { t, language, formatDate } = useLanguage();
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
      <Card title={t('SHEET_CHOOSE')}>
        <CheckList
          options={patients.map(({ id, name, birthDate }) => ({ value: id, label: `${name}, ${formatDate(birthDate)}` }))}
          values={ids}
          onChange={setChosen}
          empty={t('PATIENT_EMPTY')}
        />
        {all.length ? (
          <>
            <Text style={styles.help}>{t('SHEET_COUNT', { count: ids.length, all: all.length })}</Text>
            <Button
              title={t(ids.length ? 'SHEET_CLEAR' : 'SHEET_ALL')}
              variant="secondary"
              onPress={() => setChosen(ids.length ? [] : all)}
            />
          </>
        ) : null}
      </Card>
      <Notice>{t('SHEET_WARNING')}</Notice>
      <ExportButtons path={`${team}/emergency-sheet?patients=${ids.join(',')}&language=${language}`} disabled={!ids.length} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: 16, lineHeight: 22, color: colors.muted },
});
