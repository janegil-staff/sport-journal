// apps/mobile/src/components/PatientForm.js
import { router } from 'expo-router';
import { useState } from 'react';
import { useLanguage } from '../i18n';
import { birthDateFromIdNumber, parseDate } from '../lib/dates';
import { errorText } from '../lib/errorText';
import { Button, Card, Field, Notice } from './ui';

const empty = {
  name: '',
  birthDate: '',
  idNumber: '',
  club: '',
  phone: '',
  email: '',
  guardian: { name: '', relation: '', phone: '', email: '' },
  regularDoctor: { name: '', office: '', phone: '' },
};

const phoneProps = { keyboardType: 'phone-pad', autoComplete: 'off' };
const emailProps = { keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off' };

// Errors that are shown at a field instead of at the bottom of the page
const idNumberErrors = ['INVALID_ID_NUMBER', 'ID_BIRTHDATE_MISMATCH', 'ONLY_TEST_NUMBERS'];
const fieldErrors = [...idNumberErrors, 'INVALID_BIRTHDATE'];

// onSave gets the values and must throw the API error if it fails
export function PatientForm({ patient = empty, submitTitle, onSave }) {
  const { t, formatDate } = useLanguage();
  const [values, setValues] = useState(patient);
  const [birthDate, setBirthDate] = useState(patient.birthDate ? formatDate(patient.birthDate) : '');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (name) => (value) => setValues((current) => ({ ...current, [name]: value }));
  const setIn = (group) => (name) => (value) =>
    setValues((current) => ({ ...current, [group]: { ...current[group], [name]: value } }));
  const setGuardian = setIn('guardian');
  const setDoctor = setIn('regularDoctor');

  function setIdNumber(text) {
    const idNumber = text.replace(/\D/g, '').slice(0, 11);
    set('idNumber')(idNumber);
    const suggestion = birthDateFromIdNumber(idNumber);
    if (suggestion && !birthDate) setBirthDate(formatDate(suggestion));
  }

  async function save(confirmDuplicate = false) {
    if (saving) return;
    const parsed = parseDate(birthDate);
    if (!parsed) {
      setError({ code: 'INVALID_BIRTHDATE' });
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave({ ...values, birthDate: parsed, confirmDuplicate });
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card title={t('PATIENT_PERSON')}>
        <Field label={t('PATIENT_NAME')} value={values.name} onChangeText={set('name')} autoComplete="off" />
        <Field
          label={t('PATIENT_ID_NUMBER')}
          hint={t('PATIENT_ID_HINT')}
          error={idNumberErrors.includes(error?.code) ? errorText(t, error) : null}
          value={values.idNumber}
          onChangeText={setIdNumber}
          keyboardType="number-pad"
          autoComplete="off"
        />
        <Field
          label={t('PATIENT_BIRTHDATE')}
          hint={t('PATIENT_BIRTHDATE_HINT')}
          error={error?.code === 'INVALID_BIRTHDATE' ? errorText(t, error) : null}
          value={birthDate}
          onChangeText={setBirthDate}
          keyboardType="numbers-and-punctuation"
          autoComplete="off"
        />
        <Field label={t('PATIENT_CLUB')} value={values.club} onChangeText={set('club')} autoComplete="off" />
      </Card>
      <Card title={t('PATIENT_CONTACT')}>
        <Field label={t('PATIENT_PHONE')} value={values.phone} onChangeText={set('phone')} {...phoneProps} />
        <Field label={t('PATIENT_EMAIL')} value={values.email} onChangeText={set('email')} {...emailProps} />
      </Card>
      <Card title={t('PATIENT_GUARDIAN')}>
        <Field label={t('PATIENT_NAME')} value={values.guardian.name} onChangeText={setGuardian('name')} autoComplete="off" />
        <Field label={t('PATIENT_RELATION')} value={values.guardian.relation} onChangeText={setGuardian('relation')} autoComplete="off" />
        <Field label={t('PATIENT_PHONE')} value={values.guardian.phone} onChangeText={setGuardian('phone')} {...phoneProps} />
        <Field label={t('PATIENT_EMAIL')} value={values.guardian.email} onChangeText={setGuardian('email')} {...emailProps} />
      </Card>
      <Card title={t('PATIENT_DOCTOR')}>
        <Field label={t('PATIENT_NAME')} value={values.regularDoctor.name} onChangeText={setDoctor('name')} autoComplete="off" />
        <Field label={t('PATIENT_OFFICE')} value={values.regularDoctor.office} onChangeText={setDoctor('office')} autoComplete="off" />
        <Field label={t('PATIENT_PHONE')} value={values.regularDoctor.phone} onChangeText={setDoctor('phone')} {...phoneProps} />
      </Card>

      {error && !fieldErrors.includes(error.code) ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
      {error?.data?.patients?.map(({ id, name }) => (
        <Button
          key={id}
          title={t('PATIENT_OPEN_EXISTING', { name })}
          variant="secondary"
          onPress={() => router.replace({ pathname: '/patients/[id]', params: { id } })}
        />
      ))}
      {error?.code === 'POSSIBLE_DUPLICATE' ? (
        <Button title={t('PATIENT_REGISTER_ANYWAY')} onPress={() => save(true)} loading={saving} />
      ) : (
        <Button title={submitTitle} onPress={() => save()} loading={saving} disabled={!values.name || !birthDate} />
      )}
    </>
  );
}
