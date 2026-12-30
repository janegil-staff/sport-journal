// apps/mobile/src/components/ExportButtons.js
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useSession } from '../context/session';
import { useLanguage } from '../i18n';
import { deleteExports, printExport, saveExport, shareExport } from '../lib/exportFile';
import { Button, Notice } from './ui';

// Prints, shares or downloads a PDF from the API, or shares or downloads a zip file
export function ExportButtons({ path, name: fileName = 'SportJournal.pdf', disabled = false }) {
  const { t } = useLanguage();
  const { session } = useSession();
  const [working, setWorking] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => deleteExports, []);

  async function run(name, action) {
    if (working) return;
    setFailed(false);
    setWorking(name);
    try {
      await action(path, session.token, fileName);
    } catch (error) {
      // Closing the print window on iOS is not an error
      if (!/did not complete/i.test(error?.message ?? '')) setFailed(true);
    } finally {
      setWorking(null);
    }
  }

  const button = (name, title, action, variant) => (
    <Button
      title={t(title)}
      variant={variant}
      loading={working === name}
      disabled={disabled || !!working}
      onPress={() => run(name, action)}
    />
  );
  return (
    <>
      {failed ? <Notice tone="danger">{t('ERROR_EXPORT_FAILED')}</Notice> : null}
      {Platform.OS === 'web' ? (
        button('save', fileName.endsWith('.pdf') ? 'EXPORT_DOWNLOAD' : 'EXPORT_DOWNLOAD_FILE', saveExport)
      ) : (
        <>
          {fileName.endsWith('.pdf') ? button('print', 'EXPORT_PRINT', printExport) : null}
          {button('share', 'EXPORT_SHARE', shareExport, 'secondary')}
        </>
      )}
    </>
  );
}
