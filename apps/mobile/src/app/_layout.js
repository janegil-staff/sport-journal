// src/app/_layout.js
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScreenGuard } from '../components/ScreenGuard';
import { SessionProvider, useSession } from '../context/session';
import { LanguageProvider } from '../i18n';

function Navigation() {
  const { session } = useSession();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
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
