// apps/mobile/src/app/patients/new.js
import { router } from 'expo-router';
import { useState } from 'react';
import { PatientForm } from '../../components/PatientForm';
import { Choice, Notice, Row, Screen } from '../../components/ui';
import { useApi, useSession } from '../../context/session';
import { useLanguage } from '../../i18n';

export default function NewPatient() {
  const { t } = useLanguage();
  const { session } = useSession();
  const api = useApi();
  const accesses = (session?.user.accesses ?? []).filter(
    ({ status, rights }) => status === 'ACTIVE' && rights.includes('WRITE')
  );
  const [chosen, setChosen] = useState(null);
  const access = accesses.find(({ id }) => id === chosen) ?? accesses[0];

  if (!access) {
    return (
      <Screen>
        <Notice tone="danger">{t('ERROR_NO_ACCESS')}</Notice>
      </Screen>
    );
  }

  async function save(values) {
    const { patient } = await api('/patients', { method: 'POST', body: { ...values, accessId: access.id } });
    router.replace({ pathname: '/patients/[id]', params: { id: patient.id } });
  }

  return (
    <Screen>
      {accesses.length > 1 ? (
        <Choice
          label={t('PATIENT_TEAM')}
          value={access.id}
          onChange={setChosen}
          options={accesses.map(({ id, team, event }) => ({ value: id, label: `${team}, ${event}` }))}
        />
      ) : (
        <Row label={t('PATIENT_TEAM')} value={access.team} />
      )}
      <PatientForm submitTitle={t('PATIENT_REGISTER')} onSave={save} />
    </Screen>
  );
}
