// apps/mobile/src/app/journal/remove.js
// Deletes a whole journal with the person: when it is empty, or handed over to somebody else
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { CheckList } from '../../components/CheckList';
import { Confirm } from '../../components/Confirm';
import { Loading } from '../../components/Loading';
import { Card, Choice, Field, Notice, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useSave } from '../../components/useSave';
import { useApi } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { colors } from '../../theme';

const conditions = {
  EMPTY: ['MISTAKE'],
  HANDED_OVER: ['INFORMED', 'RECEIPT', 'READABLE'],
};

export default function RemovePatient() {
  const { t, formatDate } = useLanguage();
  const { patientId } = useLocalSearchParams();
  const path = encodeURIComponent(patientId);
  const api = useApi();
  const { data, error: loadError } = useLoad(`/patients/${path}`, `/journal/patients/${path}`);
  const { error, saving, run } = useSave();
  const [ground, setGround] = useState(null);
  const [confirmed, setConfirmed] = useState([]);
  const [recipient, setRecipient] = useState('');
  const [reason, setReason] = useState('');
  if (!data) return <Loading error={loadError} />;

  const [{ patient }, { canDeletePatient }] = data;
  const chosen = ground ?? canDeletePatient[0];
  if (!chosen) return <Loading error={{ code: 'NOT_RESPONSIBLE' }} />;
  const handedOver = chosen === 'HANDED_OVER';
  const doctors = error?.code === 'JOURNAL_HAS_DRAFTS' ? error.data.doctors.join(', ') : null;
  const needed = [...conditions[chosen], ...(doctors && handedOver ? ['DRAFTS'] : [])];

  const save = () =>
    run(async () => {
      await api(`/journal/patients/${path}/delete`, {
        method: 'POST',
        body: {
          ground: chosen,
          recipient: handedOver ? recipient : '',
          reason,
          confirmed: true,
          discardDrafts: confirmed.includes('DRAFTS'),
        },
      });
      router.dismissTo('/patients');
    });

  return (
    <Screen>
      <Card title={`${patient.name}, ${formatDate(patient.birthDate)}`}>
        <Notice tone="danger">{t('REMOVE_WARNING')}</Notice>
        <Choice
          label={t('DELETE_GROUND')}
          value={chosen}
          onChange={(value) => {
            setGround(value);
            setConfirmed([]);
          }}
          options={canDeletePatient.map((value) => ({ value, label: t(`DELETE_GROUND_${value}`) }))}
        />
        {handedOver ? (
          <Field label={t('REMOVE_RECIPIENT')} hint={t('REMOVE_RECIPIENT_HINT')} value={recipient} onChangeText={setRecipient} maxLength={200} />
        ) : null}
        <Text style={styles.label}>{t('REMOVE_CONFIRM_THAT')}</Text>
        <CheckList
          options={needed.map((value) => ({ value, label: t(`REMOVE_CONDITION_${value}`) }))}
          values={confirmed}
          onChange={setConfirmed}
        />
        <Field label={t('REASON')} hint={t('REMOVE_REASON_HINT')} value={reason} onChangeText={setReason} maxLength={1000} multiline />
        {error ? (
          <Notice tone="danger">{doctors ? t('ERROR_JOURNAL_HAS_DRAFTS', { doctors }) : errorText(t, error)}</Notice>
        ) : null}
        <Confirm
          title={t('REMOVE_SAVE')}
          question={t('REMOVE_CONFIRM', { name: patient.name })}
          variant="primary"
          loading={saving}
          disabled={
            !reason.trim() || (handedOver && !recipient.trim()) || needed.some((value) => !confirmed.includes(value))
          }
          onConfirm={save}
        />
      </Card>
      <Card title={t('REMOVE_OLD_TITLE')}>
        <Text style={styles.text}>{t('REMOVE_OLD_HELP')}</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15, fontWeight: '500', color: colors.text },
  text: { fontSize: 16, lineHeight: 22, color: colors.text },
});
