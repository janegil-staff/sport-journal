// src/app/sign-in.js
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as authApi from '../api/auth';
import { LanguagePicker } from '../components/LanguagePicker';
import { Button, Card, Field, Notice, Screen } from '../components/ui';
import { useSession } from '../context/session';
import { useLanguage } from '../i18n';
import { canUsePasskeys, getPasskey } from '../lib/passkey';
import { colors, space } from '../theme';

const knownErrors = [
  'CHALLENGE_EXPIRED',
  'INVALID_CODE',
  'INVALID_LOGIN',
  'NETWORK',
  'NOT_CONFIGURED',
  'PASSKEY_FAILED',
  'PASSKEY_NONE_HERE',
  'PASSKEY_UNKNOWN',
  'TOO_MANY_ATTEMPTS',
];

export default function SignIn() {
  const { t } = useLanguage();
  const { signIn, expired } = useSession();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function run(action) {
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      await action();
    } catch (e) {
      if (e.code === 'PASSKEY_CANCELLED') return; // The person closed the window
      setError(knownErrors.includes(e.code) ? e.code : 'UNKNOWN');
    } finally {
      setLoading(false);
    }
  }

  const submitPasskey = () =>
    run(async () => {
      const { challengeId: id, options } = await authApi.startPasskeySignIn();
      signIn(await authApi.passkeySignIn(id, await getPasskey(options)));
    });

  const submitLogin = () => {
    if (!email || !password) return;
    run(async () => {
      const result = await authApi.login(email, password);
      setPassword('');
      setChallengeId(result.challengeId);
    });
  };

  const submitCode = () => {
    if (code.length !== 6) return;
    run(async () => signIn(await authApi.verifyCode(challengeId, code)));
  };

  const goBack = () => {
    setChallengeId(null);
    setCode('');
    setError(null);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <Screen centered>
        <View style={styles.brand}>
          <Text accessibilityRole="header" style={styles.name}>
            SportJournal
          </Text>
          <Text style={styles.tagline}>{t('AUTH_TAGLINE')}</Text>
        </View>

        {expired && !challengeId ? <Notice>{t('AUTH_EXPIRED')}</Notice> : null}

        {challengeId ? (
          <Card title={t('AUTH_CODE_TITLE')}>
            <Text style={styles.help}>{t('AUTH_CODE_HELP')}</Text>
            <Field
              key="code"
              label={t('AUTH_CODE')}
              value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              onSubmitEditing={submitCode}
            />
            {error ? <Notice tone="danger">{t(`ERROR_${error}`)}</Notice> : null}
            <Button title={t('AUTH_SIGN_IN')} onPress={submitCode} loading={loading} disabled={code.length !== 6} />
            <Button title={t('AUTH_BACK')} onPress={goBack} variant="secondary" />
          </Card>
        ) : (
          <Card>
            {canUsePasskeys ? <Button title={t('PASSKEY_SIGN_IN')} onPress={submitPasskey} loading={loading} /> : null}
            <Field
              key="email"
              label={t('AUTH_EMAIL')}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
            />
            <Field
              key="password"
              label={t('AUTH_PASSWORD')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              onSubmitEditing={submitLogin}
            />
            {error ? <Notice tone="danger">{t(`ERROR_${error}`)}</Notice> : null}
            <Button
              title={t('AUTH_CONTINUE')}
              variant={canUsePasskeys ? 'secondary' : 'primary'}
              onPress={submitLogin}
              loading={loading}
              disabled={!email || !password}
            />
            <Button title={t('ACTIVATE_HAVE_INVITE')} onPress={() => router.push('/activate')} variant="secondary" />
          </Card>
        )}

        <Text style={styles.help}>{t('AUTH_LOST')}</Text>
        <LanguagePicker />
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  brand: { gap: space.xs, marginBottom: space.sm },
  name: { fontSize: 32, fontWeight: '700', color: colors.primary },
  tagline: { fontSize: 16, color: colors.muted },
  help: { fontSize: 16, lineHeight: 22, color: colors.muted },
});
