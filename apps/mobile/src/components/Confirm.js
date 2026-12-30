// apps/mobile/src/components/Confirm.js
// A button that asks once more in the page. Works the same on phones and in the browser.
import { useState } from 'react';
import { View } from 'react-native';
import { useLanguage } from '../i18n';
import { space } from '../theme';
import { Button, Notice } from './ui';

export function Confirm({ title, question, onConfirm, variant = 'secondary', loading = false, disabled = false }) {
  const { t } = useLanguage();
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return <Button title={title} variant={variant} loading={loading} disabled={disabled} onPress={() => setAsking(true)} />;
  }
  return (
    <View style={{ gap: space.sm }}>
      <Notice>{question}</Notice>
      <Button
        title={title}
        loading={loading}
        onPress={() => {
          setAsking(false);
          onConfirm();
        }}
      />
      <Button title={t('CANCEL')} variant="secondary" onPress={() => setAsking(false)} />
    </View>
  );
}
