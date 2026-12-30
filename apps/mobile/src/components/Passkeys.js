// apps/mobile/src/components/Passkeys.js
// The person's own passkeys, on the settings page
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useApi } from '../context/session';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { canUsePasskeys, createPasskey, deviceName } from '../lib/passkey';
import { colors, space } from '../theme';
import { Confirm } from './Confirm';
import { Button, Card, Notice } from './ui';
import { useLoad } from './useLoad';

export function Passkeys() {
  const { t, formatDateTime } = useLanguage();
  const api = useApi();
  const { data, error: loadError, reload } = useLoad('/passkeys');
  const [error, setError] = useState(null);
  const [added, setAdded] = useState(false);
  const [working, setWorking] = useState(null); // 'add' or the id being removed

  async function run(name, action) {
    if (working) return;
    setError(null);
    setAdded(false);
    setWorking(name);
    try {
      await action();
      reload();
    } catch (e) {
      if (e.code !== 'PASSKEY_CANCELLED') setError(e);
    } finally {
      setWorking(null);
    }
  }

  const add = () =>
    run('add', async () => {
      const { challengeId, options } = await api('/passkeys/start', { method: 'POST' });
      const response = await createPasskey(options);
      await api('/passkeys', { method: 'POST', body: { challengeId, response, device: deviceName } });
      setAdded(true);
    });
  const remove = (id) => run(id, () => api(`/passkeys/${id}`, { method: 'DELETE' }));

  const passkeys = data?.[0].passkeys;
  if (!canUsePasskeys && !passkeys?.length) return null;
  const shown = error ?? loadError;

  return (
    <Card title={t('PASSKEY_TITLE')}>
      <Text style={styles.text}>{t('PASSKEY_HELP')}</Text>
      {!passkeys && !loadError ? <ActivityIndicator color={colors.primary} /> : null}
      {passkeys?.map((passkey) => (
        <View key={passkey.id} style={styles.passkey}>
          <Text style={styles.name}>{passkey.device}</Text>
          <Text style={styles.muted}>{t('PASSKEY_CREATED', { date: formatDateTime(passkey.createdAt) })}</Text>
          <Text style={styles.muted}>
            {passkey.lastUsedAt ? t('PASSKEY_USED', { date: formatDateTime(passkey.lastUsedAt) }) : t('PASSKEY_UNUSED')}
          </Text>
          <Confirm
            title={t('PASSKEY_REMOVE')}
            question={t('PASSKEY_REMOVE_CONFIRM', { device: passkey.device })}
            loading={working === passkey.id}
            onConfirm={() => remove(passkey.id)}
          />
        </View>
      ))}
      {added ? <Notice>{t('PASSKEY_ADDED')}</Notice> : null}
      {shown ? <Notice tone="danger">{errorText(t, shown)}</Notice> : null}
      {canUsePasskeys ? <Button title={t('PASSKEY_ADD')} onPress={add} loading={working === 'add'} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 23, color: colors.text },
  passkey: { gap: space.xs },
  name: { fontSize: 17, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
