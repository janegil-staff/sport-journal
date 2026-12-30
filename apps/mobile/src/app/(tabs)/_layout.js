// src/app/(tabs)/_layout.js
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

const icon = (name) =>
  function TabIcon({ color, size }) {
    return <Ionicons name={name} color={color} size={size} />;
  };

export default function TabsLayout() {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        headerTitleStyle: { color: colors.text },
        tabBarStyle: { height: 60 + insets.bottom },
        tabBarLabelStyle: { fontSize: 12, lineHeight: 16 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('NAV_HOME'), tabBarIcon: icon('home-outline') }} />
      <Tabs.Protected guard={session?.user.role === 'doctor'}>
        <Tabs.Screen name="patients" options={{ title: t('NAV_PATIENTS'), tabBarIcon: icon('people-outline') }} />
      </Tabs.Protected>
      <Tabs.Screen name="settings" options={{ title: t('NAV_SETTINGS'), tabBarIcon: icon('settings-outline') }} />
    </Tabs>
  );
}
