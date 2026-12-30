// apps/mobile/src/app/patients/[id].js
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { Button, Card, Notice, Row, Screen } from '../../components/ui';
import { usePatient } from '../../components/usePatient';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { colors } from '../../theme';

function Details({ title, rows }) {
  const filled = rows.filter(([, value]) => value);
  if (!filled.length) return null;
  return (
    <Card title={title}>
      {filled.map(([label, value]) => (
        <Row key={label} label={label} value={value} />
      ))}
    </Card>
  );
}

export default function Patient() {
  const { t, formatDate } = useLanguage();
  const { id } = useLocalSearchParams();
  const { patient, error } = usePatient(id);

  if (!patient) {
    return (
      <Screen>
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : <ActivityIndicator color={colors.primary} />}
      </Screen>
    );
  }

  const { guardian } = patient;
  const idNumber = patient.idNumber && `${patient.idNumber.slice(0, 6)} ${patient.idNumber.slice(6)}`;

  return (
    <Screen>
      <Text accessibilityRole="header" style={styles.name}>
        {patient.name}
      </Text>
      <Details
        title={t('PATIENT_PERSON')}
        rows={[
          [t('PATIENT_BIRTHDATE'), formatDate(patient.birthDate)],
          [t('PATIENT_ID_NUMBER'), idNumber],
          [t('PATIENT_TEAM'), patient.team],
          [t('PATIENT_CLUB'), patient.club],
        ]}
      />
      <Details
        title={t('PATIENT_CONTACT')}
        rows={[
          [t('PATIENT_PHONE'), patient.phone],
          [t('PATIENT_EMAIL'), patient.email],
        ]}
      />
      <Details
        title={t('PATIENT_GUARDIAN')}
        rows={[
          [t('PATIENT_NAME'), guardian.name],
          [t('PATIENT_RELATION'), guardian.relation],
          [t('PATIENT_PHONE'), guardian.phone],
          [t('PATIENT_EMAIL'), guardian.email],
        ]}
      />
      {patient.canEdit ? (
        <Button
          title={t('PATIENT_EDIT')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/patients/edit/[id]', params: { id: patient.id } })}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 26, fontWeight: '700', color: colors.text },
});
