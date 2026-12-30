// apps/mobile/src/app/journal/[id].js
import { router, useLocalSearchParams } from 'expo-router';
import { Loading } from '../../components/Loading';
import { NoteContent } from '../../components/NoteContent';
import { Button, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useLanguage } from '../../i18n';

export default function Note() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams();
  const { data, error } = useLoad(`/journal/notes/${encodeURIComponent(id)}`);
  if (!data) return <Loading error={error} />;

  const [{ note, earlier, canCorrect }] = data;
  return (
    <Screen>
      <NoteContent note={note} />
      {canCorrect ? (
        <Button
          title={t('NOTE_CORRECT')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/correct/[id]', params: { id: note.id } })}
        />
      ) : null}
      {earlier.map((version) => (
        <NoteContent key={version.id} note={version} title={t('NOTE_EARLIER', { version: version.version })} />
      ))}
    </Screen>
  );
}
