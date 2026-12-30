// apps/mobile/src/components/Loading.js
import { ActivityIndicator } from 'react-native';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { colors } from '../theme';
import { Notice, Screen } from './ui';

export function Loading({ error }) {
  const { t } = useLanguage();
  return (
    <Screen>
      {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : <ActivityIndicator color={colors.primary} />}
    </Screen>
  );
}
