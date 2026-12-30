// apps/mobile/src/app/_layout.js
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScreenGuard } from '../components/ScreenGuard';
import { SessionProvider, useSession } from '../context/session';
import { LanguageProvider, useLanguage } from '../i18n';
import { colors } from '../theme';

function Navigation() {
  const { session } = useSession();
  const { t } = useLanguage();
  return (
    <Stack
      screenOptions={{
        // iOS 26 makes headers see-through by default, with the content underneath
        headerTransparent: false,
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text },
        headerBackTitle: t('AUTH_BACK'),
      }}
    >
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={session?.user.role === 'doctor'}>
        <Stack.Screen name="patients/new" options={{ title: t('PATIENT_NEW') }} />
        <Stack.Screen name="patients/[id]" options={{ title: t('PATIENT_TITLE') }} />
        <Stack.Screen name="patients/edit/[id]" options={{ title: t('PATIENT_EDIT') }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <LanguageProvider>
      <SessionProvider>
        <ScreenGuard />
        <StatusBar style="dark" />
        <Navigation />
      </SessionProvider>
    </LanguageProvider>
  );
}
