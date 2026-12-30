// apps/mobile/src/app/(tabs)/index.js
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Button, Card, Notice, Row, Screen } from '../../components/ui';
import { useApi, useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

export default function Home() {
  const { t, formatDate } = useLanguage();
  const { session, setUser } = useSession();
  const api = useApi();

  // The access may have changed since sign-in
  useFocusEffect(
    useCallback(() => {
      api('/auth/me')
        .then(({ user }) => setUser(user))
        .catch(() => {});
    }, [api, setUser])
  );

  if (!session) return null;
  const { name, role, accesses } = session.user;

  return (
    <Screen>
      <Text accessibilityRole="header" style={styles.title}>
        {t('HOME_WELCOME', { name })}
      </Text>
      {accesses.map((access) => (
        <Card key={access.id} title={t('HOME_ACCESS')}>
          <Notice tone={access.status === 'ACTIVE' ? 'info' : 'danger'}>
            {t(access.status === 'ACTIVE' ? 'HOME_ACCESS_ACTIVE' : 'HOME_ACCESS_INACTIVE')}
          </Notice>
          <Row label={t('HOME_FEDERATION')} value={access.federation} />
          <Row label={t('HOME_TEAM')} value={access.team} />
          <Row label={t('HOME_EVENT')} value={access.event} />
          <Row label={t('HOME_PERIOD')} value={`${formatDate(access.from)} – ${formatDate(access.to)}`} />
          <Text style={styles.note}>{t('HOME_ACCESS_ENDS')}</Text>
          {access.status === 'ACTIVE' && access.rights.includes('EXPORT') ? (
            <Button
              title={t('SHEET_TITLE')}
              variant="secondary"
              onPress={() => router.push({ pathname: '/journal/sheet', params: { accessId: access.id } })}
            />
          ) : null}
          {access.status === 'ACTIVE' && ['EXPORT', 'RESPONSIBLE'].every((right) => access.rights.includes(right)) ? (
            <Button
              title={t('HANDOVER_TITLE')}
              variant="secondary"
              onPress={() => router.push({ pathname: '/journal/handover', params: { accessId: access.id } })}
            />
          ) : null}
        </Card>
      ))}
      {accesses.length ? null : <Notice>{t(role === 'admin' ? 'HOME_ADMIN_INFO' : 'HOME_NO_ACCESS')}</Notice>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
