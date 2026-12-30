// apps/mobile/src/components/NoteFields.js
import { StyleSheet, View } from 'react-native';
import { useLanguage } from '../i18n';
import { space } from '../theme';
import { Card, Field } from './ui';

export function NoteFields({ values, onChange }) {
  const { t } = useLanguage();
  const set = (name) => (value) => onChange({ ...values, [name]: value });
  const setContent = (name) => (value) => onChange({ ...values, content: { ...values.content, [name]: value } });
  const long = (name, label) => (
    <Field label={t(label)} value={values.content[name]} onChangeText={setContent(name)} multiline maxLength={10000} />
  );

  return (
    <Card>
      <View style={styles.pair}>
        <View style={styles.half}>
          <Field label={t('NOTE_DATE')} value={values.day} onChangeText={set('day')} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={styles.half}>
          <Field label={t('NOTE_TIME')} value={values.time} onChangeText={set('time')} keyboardType="numbers-and-punctuation" />
        </View>
      </View>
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
