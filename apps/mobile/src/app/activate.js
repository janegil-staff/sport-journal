// apps/mobile/src/app/activate.js
// Opened by the invitation link, or from the sign-in page by pasting the link
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as authApi from '../api/auth';
import { LanguagePicker } from '../components/LanguagePicker';
import { QrCode } from '../components/QrCode';
import { Button, Card, Field, Notice, Screen } from '../components/ui';
import { useSession } from '../context/session';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { inviteToken } from '../lib/inviteToken';
import { colors } from '../theme';

const AUTHENTICATOR_URL =
  Platform.OS === 'ios'
    ? 'https://apps.apple.com/app/google-authenticator/id388497605'
    : 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2';

export default function Activate() {
  const { token } = useLocalSearchParams();
  // A new link starts from the beginning
  return <Activation key={token ?? ''} linkToken={typeof token === 'string' ? token : null} />;
}

function Activation({ linkToken }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [link, setLink] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [error, setError] = useState(null); // { field, text }
  const [loading, setLoading] = useState(false);

  async function start() {
    if (loading || setupCode.length !== 8) return;
    const token = linkToken ?? inviteToken(link);
    if (!token) {
      setError({ field: 'link', text: t('ACTIVATE_LINK_INVALID') });
      return;
    }
    setError(null);
    setLoading(true);
    try {
      setSetup({ ...(await authApi.startActivation(token, setupCode)), token, setupCode });
    } catch (e) {
      setError({ field: e.code === 'INVALID_SETUP_CODE' ? 'setupCode' : undefined, text: errorText(t, e) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <Screen centered={!setup}>
        <Text accessibilityRole="header" style={styles.title}>
          {setup ? t('ACTIVATE_WELCOME', { name: setup.name }) : t('ACTIVATE_TITLE')}
        </Text>
        {setup ? (
          <Setup setup={setup} />
        ) : (
          <Card>
            <Text style={styles.help}>{t('ACTIVATE_INTRO')}</Text>
            {linkToken ? null : (
              <Field
                label={t('ACTIVATE_LINK')}
                value={link}
                onChangeText={setLink}
                error={error?.field === 'link' ? error.text : null}
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}
            <Field
              label={t('ACTIVATE_SETUP_CODE')}
              hint={t('ACTIVATE_SETUP_CODE_HELP')}
              error={error?.field === 'setupCode' ? error.text : null}
              value={setupCode}
              onChangeText={(value) => setSetupCode(value.replace(/\D/g, '').slice(0, 8))}
              keyboardType="number-pad"
              autoComplete="off"
              onSubmitEditing={start}
            />
            {error && !error.field ? <Notice tone="danger">{error.text}</Notice> : null}
            <Button title={t('ACTIVATE_START')} onPress={start} loading={loading} disabled={(!linkToken && !link) || setupCode.length !== 8} />
          </Card>
        )}
        <Button title={t('AUTH_BACK')} onPress={() => router.replace('/sign-in')} variant="secondary" />
        <LanguagePicker />
      </Screen>
    </SafeAreaView>
  );
}

function Setup({ setup }) {
  const { t } = useLanguage();
  const { signIn } = useSession();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState(null); // { field, text }
  const [noApp, setNoApp] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  const errorAt = (field) => (error?.field === field ? error.text : null);

  async function finish() {
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      if (password.length < 8) return setError({ field: 'password', text: t('ACTIVATE_PASSWORD_HINT') });
      if (password !== repeat) return setError({ field: 'repeat', text: t('ACTIVATE_REPEAT_WRONG') });
      signIn(await authApi.activate(setup.token, setup.setupCode, password, code));
    } catch (e) {
      const field = { WEAK_PASSWORD: 'password', INVALID_CODE: 'code' }[e.code];
      setError({ field, text: errorText(t, e) });
    } finally {
      setLoading(false);
    }
  }

  async function copyKey() {
    await Clipboard.setStringAsync(setup.secret);
    setCopied(true);
  }

  return (
    <>
      <Card title={t('ACTIVATE_STEP_PASSWORD')}>
        <Field
          label={t('ACTIVATE_PASSWORD')}
          hint={t('ACTIVATE_PASSWORD_HINT')}
          error={errorAt('password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          maxLength={200}
        />
        <Field
          label={t('ACTIVATE_REPEAT')}
          error={errorAt('repeat')}
          value={repeat}
          onChangeText={setRepeat}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          maxLength={200}
        />
      </Card>

      <Card title={t('ACTIVATE_STEP_APP')}>
        <Button
          title={t('ACTIVATE_OPEN_APP')}
          onPress={() => Linking.openURL(setup.otpauthUrl).then(() => setNoApp(false), () => setNoApp(true))}
        />
        {noApp ? <Notice tone="danger">{t('ACTIVATE_NO_APP')}</Notice> : null}
        <Button
          title={t('ACTIVATE_GET_APP')}
          onPress={() => Linking.openURL(AUTHENTICATOR_URL).catch(() => {})}
          variant="secondary"
        />
        <Text style={styles.help}>{t('ACTIVATE_OLD_ENTRY')}</Text>
        <Text style={styles.help}>{t('ACTIVATE_SCAN')}</Text>
        <QrCode value={setup.otpauthUrl} label="QR" />
        <Text style={styles.help}>{t('ACTIVATE_KEY_HELP')}</Text>
        <Text accessibilityLabel={t('ACTIVATE_KEY')} selectable style={styles.key}>
          {setup.secret.match(/.{1,4}/g).join(' ')}
        </Text>
        <Button title={copied ? t('ACTIVATE_COPIED') : t('ACTIVATE_COPY_KEY')} onPress={copyKey} variant="secondary" />
      </Card>

      <Card title={t('ACTIVATE_STEP_CODE')}>
        <Field
          label={t('AUTH_CODE')}
          hint={t('ACTIVATE_CODE_HELP')}
          error={errorAt('code')}
          value={code}
          onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
        />
        {error && !error.field ? <Notice tone="danger">{error.text}</Notice> : null}
        <Button
          title={t('ACTIVATE_FINISH')}
          onPress={finish}
          loading={loading}
          disabled={!password || !repeat || code.length !== 6}
        />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  title: { fontSize: 28, fontWeight: '700', color: colors.primary },
  help: { fontSize: 16, lineHeight: 22, color: colors.muted },
  key: { fontSize: 18, lineHeight: 26, letterSpacing: 1, color: colors.text },
});
