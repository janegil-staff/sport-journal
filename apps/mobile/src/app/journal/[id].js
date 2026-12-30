// apps/mobile/src/app/journal/[id].js
import { router, useLocalSearchParams } from 'expo-router';
import { Loading } from '../../components/Loading';
import { NoteContent } from '../../components/NoteContent';
import { Button, Notice, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useLanguage } from '../../i18n';

export default function Note() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams();
  const { data, error } = useLoad(`/journal/notes/${encodeURIComponent(id)}`);
  if (!data) return <Loading error={error} />;

  const [{ note, earlier, canCorrect, canDelete, canBlock, blocked }] = data;
  const about = { patientId: note.patientId };
  return (
    <Screen>
      {blocked ? <Notice>{t('BLOCK_MARK')}</Notice> : null}
      <NoteContent note={note} />
      {canCorrect ? (
        <Button
          title={t('NOTE_CORRECT')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/correct/[id]', params: { id: note.id } })}
        />
      ) : null}
      {canBlock ? (
        <Button
          title={t('BLOCK_ADD_NOTE')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/block', params: { ...about, noteId: note.id } })}
        />
      ) : null}
      {earlier.map((version) => (
        <NoteContent key={version.id} note={version} title={t('NOTE_EARLIER', { version: version.version })} />
      ))}
      {canDelete ? (
        <Button
          title={t('DELETE_TITLE_NOTE')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/delete', params: { ...about, kind: 'NOTE', id: note.id } })}
        />
      ) : null}
    </Screen>
  );
}
