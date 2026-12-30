// src/app/(tabs)/settings.js
import { StyleSheet, Text } from 'react-native';
import { LanguagePicker } from '../../components/LanguagePicker';
import { Passkeys } from '../../components/Passkeys';
import { Button, Card, Row, Screen } from '../../components/ui';
import { INACTIVITY_MS } from '../../config';
import { useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

export default function Settings() {
  const { t } = useLanguage();
  const { session, signOut } = useSession();
  if (!session) return null;

  const { name, role } = session.user;

  return (
    <Screen>
      <Card>
        <Row label={t('SETTINGS_USER')} value={`${name} (${t(`ROLE_${role.toUpperCase()}`)})`} />
      </Card>
      <Card title={t('SETTINGS_LANGUAGE')}>
        <LanguagePicker />
      </Card>
      <Passkeys />
      <Card title={t('SETTINGS_SECURITY')}>
        <Text style={styles.text}>{t('SETTINGS_SECURITY_INFO', { minutes: INACTIVITY_MS / 60000 })}</Text>
      </Card>
      <Button title={t('AUTH_SIGN_OUT')} onPress={() => signOut()} variant="secondary" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 23, color: colors.text },
});
