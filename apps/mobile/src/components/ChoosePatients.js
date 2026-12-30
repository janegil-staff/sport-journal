// apps/mobile/src/components/ChoosePatients.js
import { StyleSheet, Text } from 'react-native';
import { useLanguage } from '../i18n';
import { colors } from '../theme';
import { CheckList } from './CheckList';
import { Button, Card } from './ui';

// chosen: the ids that are ticked
export function ChoosePatients({ title, patients, chosen, onChange }) {
  const { t, formatDate } = useLanguage();
  return (
    <Card title={title}>
      <CheckList
        options={patients.map(({ id, name, birthDate }) => ({ value: id, label: `${name}, ${formatDate(birthDate)}` }))}
        values={chosen}
        onChange={onChange}
        empty={t('PATIENT_EMPTY')}
      />
      {patients.length ? (
        <>
          <Text style={styles.text}>{t('SHEET_COUNT', { count: chosen.length, all: patients.length })}</Text>
          <Button
            title={t(chosen.length ? 'SHEET_CLEAR' : 'SHEET_ALL')}
            variant="secondary"
            onPress={() => onChange(chosen.length ? [] : patients.map(({ id }) => id))}
          />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 22, color: colors.muted },
});
