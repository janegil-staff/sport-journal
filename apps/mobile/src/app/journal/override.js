// apps/mobile/src/app/journal/override.js
// Opens blocked information for an hour
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Choice, Field, Notice, Screen } from '../../components/ui';
import { useSave } from '../../components/useSave';
import { useApi } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { goBackTo } from '../../lib/goBack';

export default function OpenBlocked() {
  const { t } = useLanguage();
  const { patientId } = useLocalSearchParams();
  const api = useApi();
  const { error, saving, run } = useSave();
  const [kind, setKind] = useState('EMERGENCY');
  const [reason, setReason] = useState('');

  const save = () =>
    run(async () => {
      await api(`/journal/patients/${encodeURIComponent(patientId)}/override`, { method: 'POST', body: { kind, reason } });
      goBackTo(patientId);
    });

  return (
    <Screen>
      <Card title={t('BLOCK_OVERRIDE')}>
        <Notice tone="danger">{t('BLOCK_OVERRIDE_HELP')}</Notice>
        <Choice
          label={t('BLOCK_OVERRIDE_WHY')}
          value={kind}
          onChange={setKind}
          options={['EMERGENCY', 'CONSENT'].map((value) => ({ value, label: t(`BLOCK_OVERRIDE_${value}`) }))}
        />
        <Field label={t('REASON')} value={reason} onChangeText={setReason} maxLength={1000} multiline />
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
        <Button title={t('BLOCK_OVERRIDE_SAVE')} onPress={save} loading={saving} disabled={!reason.trim()} />
      </Card>
    </Screen>
  );
}
