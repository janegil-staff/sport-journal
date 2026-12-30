// apps/mobile/src/components/NoteFields.js
import { StyleSheet, View } from 'react-native';
import { useLanguage } from '../i18n';
import { contacts } from '../lib/note';
import { space } from '../theme';
import { Card, Choice, Field } from './ui';

// Errors that are shown at a field instead of at the bottom of the page
export const noteFieldErrors = ['INVALID_CONSULTATION', 'INVALID_DIAGNOSIS_CODE'];

export function NoteFields({ values, onChange, error }) {
  const { t } = useLanguage();
  const errorFor = (code) => (error?.code === code ? t(`ERROR_${code}`) : null);
  const set = (name) => (value) => onChange({ ...values, [name]: value });
  const setContent = (name) => (value) => onChange({ ...values, content: { ...values.content, [name]: value } });
  const long = (name, label) => (
    <Field label={t(label)} value={values.content[name]} onChangeText={setContent(name)} multiline maxLength={10000} />
  );

  return (
    <Card>
      <View style={styles.pair}>
        <View style={styles.half}>
          <Field label={t('NOTE_DATE')} value={values.day} onChangeText={set('day')} error={errorFor('INVALID_CONSULTATION')} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={styles.half}>
          <Field label={t('NOTE_TIME')} value={values.time} onChangeText={set('time')} keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <Choice
        label={t('NOTE_CONTACT')}
        value={values.content.contact}
        onChange={setContent('contact')}
        options={contacts.map((value) => ({ value, label: t(`NOTE_CONTACT_${value}`) }))}
      />
      <Field
        label={t('NOTE_PLACE')}
        hint={t('NOTE_PLACE_HINT')}
        value={values.content.place ?? ''}
        onChangeText={setContent('place')}
        maxLength={200}
      />
      {long('history', 'NOTE_HISTORY')}
      {long('findings', 'NOTE_FINDINGS')}
      {long('assessment', 'NOTE_ASSESSMENT')}
      <Field
        label={t('NOTE_DIAGNOSIS')}
        value={values.content.diagnosis}
        onChangeText={setContent('diagnosis')}
        maxLength={200}
      />
      <Field
        label={t('NOTE_DIAGNOSIS_CODE')}
        hint={t('NOTE_DIAGNOSIS_CODE_HINT')}
        error={errorFor('INVALID_DIAGNOSIS_CODE')}
        value={values.content.diagnosisCode}
        onChangeText={setContent('diagnosisCode')}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
      />
      {long('plan', 'NOTE_PLAN')}
    </Card>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
});
