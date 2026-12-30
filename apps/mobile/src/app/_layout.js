// apps/mobile/src/app/_layout.js
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LockScreen } from '../components/LockScreen';
import { ScreenGuard } from '../components/ScreenGuard';
import { SessionProvider, useSession } from '../context/session';
import { deleteExports } from '../lib/exportFile';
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
        <Stack.Screen name="journal/attach" options={{ title: t('FILE_ADD') }} />
        <Stack.Screen name="journal/file/[id]" options={{ title: t('FILE_TITLE') }} />
        <Stack.Screen name="journal/block" options={{ title: t('BLOCK_TITLE') }} />
        <Stack.Screen name="journal/override" options={{ title: t('BLOCK_TITLE') }} />
        <Stack.Screen name="journal/delete" options={{ title: t('DELETE') }} />
        <Stack.Screen name="journal/export" options={{ title: t('EXPORT_TITLE') }} />
        <Stack.Screen name="journal/sheet" options={{ title: t('SHEET_TITLE') }} />
        <Stack.Screen name="journal/handover" options={{ title: t('HANDOVER_TITLE') }} />
        <Stack.Screen name="journal/remove" options={{ title: t('REMOVE_TITLE') }} />
        <Stack.Screen name="journal/item" options={{ title: t('NAV_JOURNAL') }} />
        <Stack.Screen name="journal/write" options={{ title: t('NOTE_NEW') }} />
        <Stack.Screen name="journal/[id]" options={{ title: t('NOTE_TITLE') }} />
        <Stack.Screen name="journal/correct/[id]" options={{ title: t('NOTE_CORRECT') }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="activate" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

// In case the app was closed while an exported file was still on the phone
deleteExports();

export default function RootLayout() {
  return (
    <LanguageProvider>
      <SessionProvider>
        <ScreenGuard />
        <StatusBar style="dark" />
        <LockScreen>
          <Navigation />
        </LockScreen>
      </SessionProvider>
    </LanguageProvider>
  );
}
