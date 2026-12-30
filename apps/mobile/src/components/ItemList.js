// apps/mobile/src/components/ItemList.js
// One of the lists on the patient page. permanent: decisions that were made, so they can't be ended.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApi } from '../context/session';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { medicineFields } from '../lib/medicine';
import { isoDay } from '../lib/note';
import { colors, space } from '../theme';
import { Confirm } from './Confirm';
import { Button, Card, Notice } from './ui';

// Small, because deleting is rare and End is what people normally need
function DeleteButton({ item, patientId }) {
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('DELETE')}: ${item.name}`}
      onPress={() => router.push({ pathname: '/journal/delete', params: { patientId, kind: 'ITEM', id: item.id } })}
      style={styles.delete}
    >
      <Text style={styles.deleteText}>{t('DELETE')}</Text>
    </Pressable>
  );
}

export function ItemList({ type, items, patientId, canWrite, permanent = false, onChange }) {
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
          {medicineFields.filter((field) => item[field]).map((field) => (
            <Text key={field} style={styles.details}>
              {t(`MEDICINE_${field}`)}: {item[field]}
            </Text>
          ))}
          {item.details ? <Text style={styles.details}>{item.details}</Text> : null}
          <Text style={styles.muted}>
            {t('ITEM_BY', { name: item.addedByName, date: formatDate(isoDay(item.addedAt)) })}
          </Text>
          {canWrite && !permanent ? (
            <Confirm
              title={t('ITEM_END')}
              question={t('ITEM_END_CONFIRM', { name: item.name })}
              loading={ending === item.id}
              onConfirm={() => end(item.id)}
            />
          ) : null}
          {item.canDelete ? <DeleteButton item={item} patientId={patientId} /> : null}
        </View>
      ))}
      {ended.map((item) => (
        <View key={item.id} style={styles.item}>
          <Text style={styles.muted}>
            {t('ITEM_ENDED', { name: item.name, date: formatDate(isoDay(item.endedAt)) })}
          </Text>
          {item.canDelete ? <DeleteButton item={item} patientId={patientId} /> : null}
        </View>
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
  delete: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  deleteText: { fontSize: 15, color: colors.muted, textDecorationLine: 'underline' },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
