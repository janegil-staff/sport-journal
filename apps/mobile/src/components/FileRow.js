// apps/mobile/src/components/FileRow.js
import { router } from 'expo-router';
import { useLanguage } from '../i18n';
import { NoteRow } from './NoteRow';

export function FileRow({ file }) {
  const { t, formatDateTime } = useLanguage();
  const kind = t(file.kind === 'PDF' ? 'FILE_DOCUMENT' : 'FILE_IMAGE');
  return (
    <NoteRow
      title={file.caption || (file.kind === 'PDF' && file.name) || kind}
      details={`${kind} · ${t('FILE_BY', { date: formatDateTime(file.addedAt), name: file.addedByName })}`}
      onPress={() => router.push({ pathname: '/journal/file/[id]', params: { id: file.id } })}
    />
  );
}
