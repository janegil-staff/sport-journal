// apps/mobile/src/app/journal/delete.js
// Lawful deletion of a note, a file or one line. Every condition must be confirmed.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { CheckList } from '../../components/CheckList';
import { Confirm } from '../../components/Confirm';
import { Button, Card, Choice, Field, Notice, Screen } from '../../components/ui';
import { useSave } from '../../components/useSave';
import { useApi } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { colors } from '../../theme';

const conditions = {
  MISLEADING: ['PUBLIC', 'ARCHIVE', 'MISLEADING'],
  UNNECESSARY: ['PUBLIC', 'ARCHIVE', 'UNNECESSARY'],
  WRONG_PERSON: ['WRONG_PERSON', 'NO_REASON_TO_KEEP'],
};

export default function Delete() {
  const { t } = useLanguage();
  const { patientId, kind, id } = useLocalSearchParams();
  const api = useApi();
  const { error, saving, run } = useSave();
  const [ground, setGround] = useState('MISLEADING');
  const [requestedBy, setRequestedBy] = useState('PATIENT');
  const [confirmed, setConfirmed] = useState([]);
  const [reason, setReason] = useState('');

  const save = () =>
    run(async () => {
      await api('/journal/deletions', { method: 'POST', body: { kind, id, ground, requestedBy, reason, confirmed: true } });
      // Not one page back, because that page showed what is now gone
      router.dismissTo({ pathname: '/patients/[id]', params: { id: patientId } });
    });

  const needed = conditions[ground];
  return (
    <Screen>
      <Card title={t(`DELETE_TITLE_${kind}`)}>
        <Notice tone="danger">{t(kind === 'NOTE' ? 'DELETE_WARNING_NOTE' : 'DELETE_WARNING')}</Notice>
        <Choice
          label={t('DELETE_WHO')}
          value={requestedBy}
          onChange={setRequestedBy}
          options={['PATIENT', 'DOCTOR'].map((value) => ({ value, label: t(`DELETE_WHO_${value}`) }))}
        />
        <Choice
          label={t('DELETE_GROUND')}
          value={ground}
          onChange={(value) => {
            setGround(value);
            setConfirmed([]);
          }}
          options={Object.keys(conditions).map((value) => ({ value, label: t(`DELETE_GROUND_${value}`) }))}
        />
        <Text style={{ fontSize: 15, fontWeight: '500', color: colors.text }}>{t('DELETE_CONDITIONS')}</Text>
        <CheckList
          options={needed.map((value) => ({ value, label: t(`DELETE_CONDITION_${value}`) }))}
          values={confirmed}
          onChange={setConfirmed}
        />
        <Field
          label={t('REASON')}
          hint={t('DELETE_REASON_HINT')}
          value={reason}
          onChangeText={setReason}
          maxLength={1000}
          multiline
        />
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
        <Confirm
          title={t('DELETE_SAVE')}
          question={t('DELETE_CONFIRM')}
          variant="primary"
          loading={saving}
          disabled={!reason.trim() || confirmed.length !== needed.length}
          onConfirm={save}
        />
      </Card>
      <Card title={t('DELETE_REFUSE_TITLE')}>
        <Text style={{ fontSize: 16, lineHeight: 22, color: colors.text }}>{t('DELETE_REFUSE_HELP')}</Text>
        <Button
          title={t('REFUSAL_ADD')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/item', params: { patientId, type: 'REFUSAL' } })}
        />
      </Card>
    </Screen>
  );
}
