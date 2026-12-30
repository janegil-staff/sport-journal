// apps/mobile/src/components/ItemList.js
// The CAVE list or the medicine list on the patient page
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApi } from '../context/session';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { isoDay } from '../lib/note';
import { colors, space } from '../theme';
import { Confirm } from './Confirm';
import { Button, Card, Notice } from './ui';

export function ItemList({ type, items, patientId, canWrite, onChange }) {
  const { t, formatDate } = useLanguage();
  const api = useApi();
  const [error, setError] = useState(null);
  const [ending, setEnding] = useState(null);
  const important = type === 'CAVE' || type === 'RESERVATION';
  const active = items.filter(({ endedAt }) => !endedAt);
  const ended = items.filter(({ endedAt }) => endedAt);

  async function end(id) {
    setError(null);
    setEnding(id);
    try {
      await api(`/journal/items/${id}/end`, { method: 'POST' });
      onChange();
    } catch (e) {
      setError(e);
    } finally {
      setEnding(null);
    }
  }

  return (
    <Card title={t(`${type}_TITLE`)}>
      {active.length ? null : <Text style={styles.muted}>{t(`${type}_NONE`)}</Text>}
      {active.map((item) => (
        <View key={item.id} style={[styles.item, important && styles.cave]}>
          <Text style={[styles.name, important && styles.caveName]}>{item.name}</Text>
          {item.details ? <Text style={styles.details}>{item.details}</Text> : null}
          <Text style={styles.muted}>
            {t('ITEM_BY', { name: item.addedByName, date: formatDate(isoDay(item.addedAt)) })}
          </Text>
          {canWrite ? (
            <Confirm
              title={t('ITEM_END')}
              question={t('ITEM_END_CONFIRM', { name: item.name })}
              loading={ending === item.id}
              onConfirm={() => end(item.id)}
            />
          ) : null}
        </View>
      ))}
      {ended.map((item) => (
        <Text key={item.id} style={styles.muted}>
          {t('ITEM_ENDED', { name: item.name, date: formatDate(isoDay(item.endedAt)) })}
        </Text>
      ))}
      {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
      {canWrite ? (
        <Button
          title={t(`${type}_ADD`)}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/item', params: { patientId, type } })}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  item: { gap: space.xs },
  cave: { padding: 12, borderRadius: 8, backgroundColor: colors.dangerSoft },
  name: { fontSize: 17, fontWeight: '600', color: colors.text },
  caveName: { color: colors.danger },
  details: { fontSize: 16, color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
