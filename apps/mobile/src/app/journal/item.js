// apps/mobile/src/app/journal/item.js
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Field, Notice, Screen } from '../../components/ui';
import { useApi } from '../../context/session';
import { useLanguage } from '../../i18n';
import { medicineFields } from '../../lib/medicine';
import { errorText } from '../../lib/errorText';

export default function NewItem() {
  const { t } = useLanguage();
  const params = useLocalSearchParams();
  const type = ['MEDICATION', 'CONSENT', 'RESERVATION', 'REFUSAL', 'RETENTION'].find((known) => known === params.type) ?? 'CAVE';
  const decision = type === 'REFUSAL' || type === 'RETENTION';
  const isMedicine = type === 'MEDICATION';
  const api = useApi();
  const [name, setName] = useState('');
  const [details, setDetails] = useState('');
  const [medicine, setMedicine] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      await api(`/journal/patients/${encodeURIComponent(params.patientId)}/items`, {
        method: 'POST',
        body: { type, name, details: details.trim(), ...(isMedicine && { medicine }) },
      });
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/patients/[id]', params: { id: params.patientId } });
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Card title={t(`${type}_ADD`)}>
        <Field label={t(`${type}_NAME`)} value={name} onChangeText={setName} maxLength={200} autoFocus />
        {isMedicine
          ? medicineFields.map((field) => (
              <Field
                key={field}
                label={t(`MEDICINE_${field}`)}
                hint={t(`MEDICINE_${field}_HINT`)}
                value={medicine[field] ?? ''}
                onChangeText={(value) => setMedicine((current) => ({ ...current, [field]: value }))}
                maxLength={200}
              />
            ))
          : null}
        <Field label={t(`${type}_DETAILS`)} value={details} onChangeText={setDetails} maxLength={1000} multiline={decision} />
        {type === 'REFUSAL' ? <Notice>{t('REFUSAL_INFORM')}</Notice> : null}
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
        <Button title={t('ITEM_ADD')} onPress={save} loading={saving} disabled={!name.trim() || (decision && !details.trim())} />
      </Card>
    </Screen>
  );
}
