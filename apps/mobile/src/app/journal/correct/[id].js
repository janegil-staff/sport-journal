// apps/mobile/src/app/journal/correct/[id].js
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Confirm } from '../../../components/Confirm';
import { Loading } from '../../../components/Loading';
import { noteFieldErrors, NoteFields } from '../../../components/NoteFields';
import { Card, Field, Notice, Screen } from '../../../components/ui';
import { useLoad } from '../../../components/useLoad';
import { useApi } from '../../../context/session';
import { useLanguage } from '../../../i18n';
import { errorText } from '../../../lib/errorText';
import { isoDay, parseDateTime, timeText } from '../../../lib/note';

function CorrectionForm({ note }) {
  const { t, formatDate } = useLanguage();
  const api = useApi();
  const [values, setValues] = useState({
    day: formatDate(isoDay(note.consultationAt)),
    time: timeText(note.consultationAt),
    content: note.content,
  });
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const consultationAt = parseDateTime(values.day, values.time);
    if (!consultationAt) {
      setError({ code: 'INVALID_CONSULTATION' });
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await api(`/journal/notes/${note.id}/corrections`, {
        method: 'POST',
        body: { content: values.content, consultationAt, reason },
      });
      // The note page shows the newest version
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/journal/[id]', params: { id: note.id } });
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Notice>{t('NOTE_CORRECT_HELP')}</Notice>
      <NoteFields
        values={values}
        error={error}
        onChange={(next) => {
          setError(null);
          setValues(next);
        }}
      />
      <Card>
        <Field label={t('NOTE_REASON')} value={reason} onChangeText={setReason} multiline maxLength={1000} />
      </Card>
      {error && !noteFieldErrors.includes(error.code) ? <Notice tone="danger">{errorText(t, error)}</Notice> : null}
      <Confirm
        title={t('NOTE_CORRECT_SIGN')}
        question={t('NOTE_SIGN_CONFIRM')}
        variant="primary"
        loading={saving}
        disabled={!reason.trim()}
        onConfirm={save}
      />
    </Screen>
  );
}

export default function Correct() {
  const { id } = useLocalSearchParams();
  const { data, error } = useLoad(`/journal/notes/${encodeURIComponent(id)}`);
  if (!data) return <Loading error={error} />;
  return <CorrectionForm note={data[0].note} />;
}
