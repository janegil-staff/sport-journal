// apps/mobile/src/components/LockScreen.js
// Covers the app after some minutes without activity. What the doctor was writing is still
// there underneath, but can't be seen, touched or read aloud until the phone has been unlocked.
import { useEffect, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../context/session';
import { useLanguage } from '../i18n';
import { askToUnlock } from '../lib/unlock';
import { colors, maxWidth, space } from '../theme';
import { Button, Notice } from './ui';

export function LockScreen({ children }) {
  const { locked } = useSession();
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        pointerEvents={locked ? 'none' : 'auto'}
        accessibilityElementsHidden={locked}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
        aria-hidden={locked}
      >
        {children}
      </View>
      {locked ? <Cover /> : null}
    </View>
  );
}

function Cover() {
  const { t } = useLanguage();
  const { session, unlock, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    Keyboard.dismiss();
    // The back button must not move the page underneath
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  async function open() {
    if (asking) return;
    setAsking(true);
    setFailed(false);
    const answer = await askToUnlock({ message: t('LOCK_PROMPT'), cancel: t('CANCEL') });
    setAsking(false);
    if (answer === 'OK') unlock();
    else setFailed(answer === 'FAILED');
  }

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.cover, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.column}>
        <Text accessibilityRole="header" style={styles.title}>
          {t('LOCK_TITLE')}
        </Text>
        <Text style={styles.text}>{t('LOCK_HELP', { name: session?.user.name ?? '' })}</Text>
        {failed ? <Notice tone="danger">{t('LOCK_FAILED')}</Notice> : null}
        <Button title={t('LOCK_OPEN')} onPress={open} loading={asking} />
        <Button title={t('AUTH_SIGN_OUT')} onPress={() => signOut()} variant="secondary" disabled={asking} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: {
    zIndex: 1000,
    elevation: 1000,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  column: { width: '100%', maxWidth, padding: space.md, gap: space.md },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  text: { fontSize: 16, lineHeight: 22, color: colors.text },
});
