// apps/mobile/src/components/NoteContent.js
import { useLanguage } from '../i18n';
import { FileRow } from './FileRow';
import { Card, Notice, Row } from './ui';

export function NoteContent({ note, title }) {
  const { t, formatDateTime } = useLanguage();
  const { content } = note;
  const diagnosis = [content.diagnosis, content.diagnosisCode].filter(Boolean).join(' · ');
  const rows = [
    ['NOTE_PLACE', content.place],
    ['NOTE_CONTACT', content.contact && t(`NOTE_CONTACT_${content.contact}`)],
    ['NOTE_HISTORY', content.history],
    ['NOTE_FINDINGS', content.findings],
    ['NOTE_ASSESSMENT', content.assessment],
    ['NOTE_DIAGNOSIS', diagnosis],
    ['NOTE_PLAN', content.plan],
    ['NOTE_REASON', note.reason],
  ].filter(([, value]) => value);

  return (
    <Card title={title ?? formatDateTime(note.consultationAt)}>
      {note.intact ? null : <Notice tone="danger">{t('NOTE_BROKEN')}</Notice>}
      {title ? <Row label={t('NOTE_DATE')} value={formatDateTime(note.consultationAt)} /> : null}
      {rows.map(([label, value]) => (
        <Row key={label} label={t(label)} value={value} />
      ))}
      {note.files.map((file) => (
        <FileRow key={file.id} file={file} />
      ))}
      <Notice>
        {t('NOTE_SIGNED_BY', { name: note.authorName, hpr: note.authorHpr, date: formatDateTime(note.signedAt) })}
        {`\n${note.federation}, ${note.team}, ${note.event}`}
      </Notice>
    </Card>
  );
}
