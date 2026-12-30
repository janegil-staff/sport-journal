// apps/mobile/src/app/journal/block.js
// Blocks one note, or the whole journal, for other doctors
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { CheckList } from '../../components/CheckList';
import { Loading } from '../../components/Loading';
import { Button, Card, Choice, Field, Notice, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useSave } from '../../components/useSave';
import { useApi } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { goBackTo } from '../../lib/goBack';
import { colors } from '../../theme';

export default function NewBlock() {
  const { t } = useLanguage();
  const { patientId, noteId } = useLocalSearchParams();
  const path = `/journal/patients/${encodeURIComponent(patientId)}`;
  const api = useApi();
  const { data, error: loadError } = useLoad(`${path}/doctors`);
  const { error, saving, run } = useSave();
  const [audience, setAudience] = useState('EVERYONE');
  const [chosen, setChosen] = useState([]);
  const [wish, setWish] = useState('');
  if (!data) return <Loading error={loadError} />;

  const [{ doctors }] = data;
  const everyone = audience === 'EVERYONE';
  const save = () =>
    run(async () => {
      await api(`${path}/blocks`, { method: 'POST', body: { noteId, everyone, users: everyone ? [] : chosen, wish } });
      goBackTo(patientId);
    });

  return (
    <Screen>
      <Card title={t(noteId ? 'BLOCK_ADD_NOTE' : 'BLOCK_ADD_ALL')}>
        <Text style={styles.help}>{t(noteId ? 'BLOCK_HELP_NOTE' : 'BLOCK_HELP_ALL')}</Text>
        <Choice
          label={t('BLOCK_WHO')}
          value={audience}
          onChange={setAudience}
          options={[
            { value: 'EVERYONE', label: t('BLOCK_WHO_EVERYONE') },
            { value: 'SOME', label: t('BLOCK_WHO_SOME') },
          ]}
        />
        {everyone ? null : (
          <CheckList
            options={doctors.map(({ id, name }) => ({ value: id, label: name }))}
            values={chosen}
            onChange={setChosen}
            empty={t('BLOCK_NO_DOCTORS')}
          />
        )}
        <Field label={t('BLOCK_WISH')} hint={t('BLOCK_WISH_HINT')} value={wish} onChangeText={setWish} maxLength={1000} multiline />
        <Notice>{t('BLOCK_INFORM')}</Notice>
        {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
        <Button
          title={t('BLOCK_SAVE')}
          onPress={save}
          loading={saving}
          disabled={!wish.trim() || (!everyone && !chosen.length)}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: 16, lineHeight: 22, color: colors.muted },
});
