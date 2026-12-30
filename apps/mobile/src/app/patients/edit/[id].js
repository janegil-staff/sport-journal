// apps/mobile/src/app/patients/edit/[id].js
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { PatientForm } from '../../../components/PatientForm';
import { Notice, Screen } from '../../../components/ui';
import { usePatient } from '../../../components/usePatient';
import { useApi } from '../../../context/session';
import { useLanguage } from '../../../i18n';
import { errorText } from '../../../lib/errorText';
import { colors } from '../../../theme';

export default function EditPatient() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams();
  const api = useApi();
  const { patient, error } = usePatient(id);

  if (!patient) {
    return (
      <Screen>
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : <ActivityIndicator color={colors.primary} />}
      </Screen>
    );
  }

  async function save(values) {
    await api(`/patients/${patient.id}`, { method: 'PUT', body: values });
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/patients/[id]', params: { id: patient.id } });
  }

  return (
    <Screen>
      <PatientForm patient={patient} submitTitle={t('PATIENT_SAVE')} onSave={save} />
    </Screen>
  );
}
