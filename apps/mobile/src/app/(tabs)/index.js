// src/app/(tabs)/index.js
import { StyleSheet, Text } from 'react-native';
import { Card, Notice, Row, Screen } from '../../components/ui';
import { useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export default function Home() {
  const { t, formatDate } = useLanguage();
  const { session } = useSession();
  if (!session) return null;

  const { name, role, access } = session.user;
  // For display only. The API must enforce the access period.
  const active = access && access.from <= today() && today() <= access.to;

  return (
    <Screen>
      <Text accessibilityRole="header" style={styles.title}>
        {t('HOME_WELCOME', { name })}
      </Text>
      {access ? (
        <Card title={t('HOME_ACCESS')}>
          <Notice tone={active ? 'info' : 'danger'}>
            {t(active ? 'HOME_ACCESS_ACTIVE' : 'HOME_ACCESS_INACTIVE')}
          </Notice>
          <Row label={t('HOME_FEDERATION')} value={access.federation} />
          <Row label={t('HOME_TEAM')} value={access.team} />
          <Row label={t('HOME_EVENT')} value={access.event} />
          <Row label={t('HOME_PERIOD')} value={`${formatDate(access.from)} – ${formatDate(access.to)}`} />
          <Text style={styles.note}>{t('HOME_ACCESS_ENDS')}</Text>
        </Card>
      ) : (
        <Notice>{t(role === 'admin' ? 'HOME_ADMIN_INFO' : 'HOME_NO_ACCESS')}</Notice>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
