// apps/mobile/src/app/(tabs)/patients.js
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { PatientRow } from '../../components/PatientRow';
import { Button, Field, Notice, Screen } from '../../components/ui';
import { useApi, useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { colors } from '../../theme';

export default function Patients() {
  const { t } = useLanguage();
  const { session } = useSession();
  const api = useApi();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Searches a moment after the last key press, and again when coming back to the screen
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const timer = setTimeout(async () => {
        try {
          const found = await api('/patients/search', { method: 'POST', body: { query } });
          if (!current) return;
          setResult(found);
          setError(null);
        } catch (e) {
          if (!current) return;
          setResult(null);
          setError(e);
        }
      }, 350);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    }, [api, query])
  );

  const canRegister = session?.user.accesses.some(
    ({ status, rights }) => status === 'ACTIVE' && rights.includes('WRITE')
  );

  return (
    <Screen>
      <Field
        label={t('PATIENT_SEARCH')}
        hint={t('PATIENT_SEARCH_HINT')}
        value={query}
        onChangeText={setQuery}
        autoComplete="off"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      {canRegister ? <Button title={t('PATIENT_NEW')} onPress={() => router.push('/patients/new')} /> : null}

      {error ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
      {!result && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {result?.patients.map((patient) => (
        <PatientRow
          key={patient.id}
          patient={patient}
          onPress={() => router.push({ pathname: '/patients/[id]', params: { id: patient.id } })}
        />
      ))}
      {result && !result.patients.length ? <Text style={styles.note}>{t('PATIENT_EMPTY')}</Text> : null}
      {result?.more ? (
        <Text style={styles.note}>{t('PATIENT_MORE', { count: result.patients.length })}</Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 15, color: colors.muted },
});
