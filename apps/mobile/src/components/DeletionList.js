// apps/mobile/src/components/DeletionList.js
// What has been deleted from the journal. Only the appointed doctor gets this from the API.
import { useLanguage } from '../i18n';
import { Card, Row } from './ui';

export function DeletionList({ deletions }) {
  const { t, formatDateTime } = useLanguage();
  if (!deletions.length) return null;
  return (
    <Card title={t('DELETE_LIST')}>
      {deletions.map((deletion) => (
        <Row
          key={deletion.id}
          label={`${t(`DELETE_KIND_${deletion.kind}`)} · ${deletion.name}, ${formatDateTime(deletion.at)}`}
          value={`${t(`DELETE_GROUND_${deletion.ground}`)} ${deletion.reason}`}
        />
      ))}
    </Card>
  );
}
