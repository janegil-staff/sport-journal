// apps/mobile/src/app/journal/write.js
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Confirm } from '../../components/Confirm';
import { DraftFiles } from '../../components/DraftFiles';
import { Loading } from '../../components/Loading';
import { noteFieldErrors, NoteFields } from '../../components/NoteFields';
import { Button, Notice, Screen } from '../../components/ui';
import { useDraft } from '../../components/useDraft';
import { useApi, useSession } from '../../context/session';
import { useLanguage } from '../../i18n';
import { errorText } from '../../lib/errorText';
import { timeText } from '../../lib/note';
import { colors } from '../../theme';

function Editor({ patientId, saved }) {
  const { t } = useLanguage();
  const { values, change, status, draftId, ensure, save, sign, remove } = useDraft({ patientId, saved });
  const { session } = useSession();
  const canAttach = session?.user.accesses.some(({ status: s, rights }) => s === 'ACTIVE' && rights.includes('ATTACH'));
  const [error, setError] = useState(null);
  const [working, setWorking] = useState(false);

  async function run(action) {
    if (working) return;
    setError(null);
    setWorking(true);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      setWorking(false);
    }
  }

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/patients/[id]', params: { id: patientId } });
  };

  const statusText = {
    new: t('NOTE_DRAFT'),
    saving: t('NOTE_SAVING'),
    saved: t('NOTE_SAVED', { time: status.at ? timeText(status.at) : '' }),
    failed: t('NOTE_NOT_SAVED'),
  }[status.state];
  const failed = status.state === 'failed';
  const shownError = error ?? (failed ? status.error : null);

  return (
    <Screen>
      <Text accessibilityLiveRegion="polite" style={[styles.status, failed && { color: colors.danger }]}>
        {statusText}
      </Text>
      <NoteFields
        values={values}
        error={error}
        onChange={(next) => {
          setError(null);
          change(next);
        }}
      />
      {draftId ? <DraftFiles draftId={draftId} /> : null}
      {canAttach ? (
        <Button
          title={t('FILE_ADD')}
          variant="secondary"
          disabled={working}
          onPress={() =>
            run(async () => {
              const id = await ensure();
              router.push({ pathname: '/journal/attach', params: { patientId, draftId: id } });
            })
          }
        />
      ) : null}
      {failed ? <Notice tone="danger">{t('NOTE_NOT_SAVED')}</Notice> : null}
      {shownError && !noteFieldErrors.includes(shownError.code) ? <Notice tone="danger">{errorText(t, shownError)}</Notice> : null}
      <Confirm
        title={t('NOTE_SIGN')}
        question={t('NOTE_SIGN_CONFIRM')}
        variant="primary"
        loading={working}
        onConfirm={() =>
          run(async () => {
            const { id } = await sign();
            router.replace({ pathname: '/journal/[id]', params: { id } });
          })
        }
      />
      <Button title={t('NOTE_SAVE_DRAFT')} variant="secondary" disabled={working} onPress={() => run(save)} />
      <Confirm
        title={t('NOTE_DELETE')}
        question={t('NOTE_DELETE_CONFIRM')}
        disabled={working}
        onConfirm={() =>
          run(async () => {
            await remove();
            leave();
          })
        }
      />
    </Screen>
  );
}

export default function Write() {
  const { patientId, draftId } = useLocalSearchParams();
  const api = useApi();
  const [loaded, setLoaded] = useState({ draft: null, error: null });

  // Loaded once, so it never replaces what is being typed
  useEffect(() => {
    if (!draftId) return undefined;
    let current = true;
    api(`/journal/drafts/${encodeURIComponent(draftId)}`)
      .then(({ draft }) => current && setLoaded({ draft, error: null }))
      .catch((error) => current && setLoaded({ draft: null, error }));
    return () => {
      current = false;
    };
  }, [api, draftId]);

  if (draftId && !loaded.draft) return <Loading error={loaded.error} />;
  return <Editor patientId={loaded.draft?.patientId ?? patientId} saved={loaded.draft} />;
}

const styles = StyleSheet.create({
  status: { fontSize: 14, color: colors.muted },
});
