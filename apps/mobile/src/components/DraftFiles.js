// apps/mobile/src/components/DraftFiles.js
import { useState } from 'react';
import { View } from 'react-native';
import { useApi } from '../context/session';
import { useLanguage } from '../i18n';
import { errorText } from '../lib/errorText';
import { space } from '../theme';
import { Confirm } from './Confirm';
import { FileRow } from './FileRow';
import { Notice } from './ui';
import { useLoad } from './useLoad';

export function DraftFiles({ draftId }) {
  const { t } = useLanguage();
  const api = useApi();
  const { data, error, reload } = useLoad(`/journal/drafts/${draftId}/files`);
  const [failed, setFailed] = useState(null);
  const [removing, setRemoving] = useState(null);

  async function remove(id) {
    setFailed(null);
    setRemoving(id);
    try {
      await api(`/journal/files/${id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      setFailed(e);
    } finally {
      setRemoving(null);
    }
  }

  const shown = failed ?? error;
  return (
    <>
      {data?.[0].files.map((file) => (
        <View key={file.id} style={{ gap: space.sm }}>
          <FileRow file={file} />
          <Confirm
            title={t('FILE_REMOVE')}
            question={t('FILE_REMOVE_CONFIRM')}
            loading={removing === file.id}
            onConfirm={() => remove(file.id)}
          />
        </View>
      ))}
      {shown ? <Notice tone="danger">{errorText(t, shown)}</Notice> : null}
    </>
  );
}
