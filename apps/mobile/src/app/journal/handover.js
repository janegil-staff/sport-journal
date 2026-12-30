// apps/mobile/src/app/journal/handover.js
// When a federation stops or changes system: journals for whoever takes over, and where they went
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ChoosePatients } from '../../components/ChoosePatients';
import { ExportButtons } from '../../components/ExportButtons';
import { Loading } from '../../components/Loading';
import { Card, Notice, Row, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

export default function Handover() {
  const { t, language, formatDate, formatDateTime } = useLanguage();
  const { accessId } = useLocalSearchParams();
  const team = `/export/teams/${encodeURIComponent(accessId)}`;
  const { data, error } = useLoad(`${team}/patients`, `${team}/handovers`);
  const [chosen, setChosen] = useState([]);
  if (!data) return <Loading error={error} />;

  const [{ patients }, { handovers }] = data;
  const ids = patients.map(({ id }) => id).filter((id) => chosen.includes(id));

  return (
    <Screen>
      <Card title={t('HANDOVER_HOW')}>
        {[1, 2, 3, 4, 5].map((step) => (
          <Text key={step} style={styles.text}>{`${step}. ${t(`HANDOVER_STEP_${step}`)}`}</Text>
        ))}
      </Card>
      <ChoosePatients title={t('HANDOVER_CHOOSE')} patients={patients} chosen={ids} onChange={setChosen} />
      <Notice tone="danger">{t('HANDOVER_WARNING')}</Notice>
      <ExportButtons
        path={`${team}/archive?patients=${ids.join(',')}&language=${language}`}
        name="SportJournal.zip"
        disabled={!ids.length}
      />
      {handovers.length ? (
        <Card title={t('HANDOVER_DONE')}>
          {handovers.map((handover) => (
            <Row
              key={handover.id}
              label={`${handover.recipient} · ${formatDateTime(handover.at)}, ${handover.byName}`}
              value={`${handover.name}, ${formatDate(handover.birthDate)}`}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 23, color: colors.text },
});
