// apps/mobile/src/components/BlockInfo.js
// What the patient has blocked, on the patient page. Those who are shut out only see that
// something is blocked, and can open it in an emergency.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApi } from '../context/session';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { colors, space } from '../theme';
import { Confirm } from './Confirm';
import { Button, Card, Notice } from './ui';

export function BlockWarning({ journal, patientId }) {
  const { t, formatDateTime } = useLanguage();
  if (!journal.blocked) return null;
  if (journal.overrideUntil) {
    return <Notice tone="danger">{t('BLOCK_OPEN_UNTIL', { time: formatDateTime(journal.overrideUntil) })}</Notice>;
  }
  return (
    <Card title={t('BLOCK_HIDDEN_TITLE')}>
      <Notice tone="danger">{t('BLOCK_HIDDEN')}</Notice>
      <Button
        title={t('BLOCK_OVERRIDE')}
        variant="secondary"
        onPress={() => router.push({ pathname: '/journal/override', params: { patientId } })}
      />
    </Card>
  );
}

export function BlockList({ journal, patientId, onChange }) {
  const { t, formatDateTime } = useLanguage();
  const api = useApi();
  const [error, setError] = useState(null);
  const [ending, setEnding] = useState(null);

  async function end(id) {
    setError(null);
    setEnding(id);
    try {
      await api(`/journal/blocks/${id}/end`, { method: 'POST' });
      onChange();
    } catch (e) {
      setError(e);
    } finally {
      setEnding(null);
    }
  }

  // The dates come from the notes that are shown
  const about = ({ noteId }) => {
    if (!noteId) return t('BLOCK_ALL');
    const note = journal.notes.find(({ rootId }) => rootId === noteId);
    return t('BLOCK_NOTE', { date: note ? formatDateTime(note.consultationAt) : '–' });
  };

  return (
    <Card title={t('BLOCK_TITLE')}>
      {journal.blocks.length ? null : <Text style={styles.muted}>{t('BLOCK_NONE')}</Text>}
      {journal.blocks.map((block) => (
        <View key={block.id} style={styles.entry}>
          <Text style={styles.name}>{about(block)}</Text>
          <Text style={styles.text}>
            {block.everyone ? t('BLOCK_FOR_EVERYONE') : t('BLOCK_FOR', { names: block.doctors.join(', ') })}
          </Text>
          <Text style={styles.text}>{block.wish}</Text>
          <Text style={styles.muted}>{t('ITEM_BY', { name: block.addedByName, date: formatDateTime(block.addedAt) })}</Text>
          {journal.canEndBlocks ? (
            <Confirm
              title={t('BLOCK_END')}
              question={t('BLOCK_END_CONFIRM')}
              loading={ending === block.id}
              onConfirm={() => end(block.id)}
            />
          ) : null}
        </View>
      ))}
      {journal.overrides.map((opened) => (
        <Notice key={opened.id} tone="danger">
          {t(`BLOCK_OPENED_${opened.kind}`, { name: opened.name, date: formatDateTime(opened.at), reason: opened.reason })}
        </Notice>
      ))}
      {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
      {journal.canBlock && !journal.blocked ? (
        <Button
          title={t('BLOCK_ADD_ALL')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/block', params: { patientId } })}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  entry: { gap: space.xs },
  name: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 16, lineHeight: 22, color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
