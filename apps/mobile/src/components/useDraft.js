// apps/mobile/src/components/useDraft.js
// Saves the note while the doctor types, so nothing is lost if the phone rings or the app signs out.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useApi } from '../context/session';
import { useLanguage } from '../i18n';
import { emptyContent, isoDay, parseDateTime, timeText } from '../lib/note';

const DELAY_MS = 1500;

export function useDraft({ patientId, saved }) {
  const api = useApi();
  const { formatDate } = useLanguage();
  const [values, setValues] = useState(() => {
    const time = saved?.consultationAt ?? new Date();
    return { day: formatDate(isoDay(time)), time: timeText(time), content: saved?.content ?? emptyContent };
  });
  const [status, setStatus] = useState({ state: saved ? 'saved' : 'new', at: saved?.updatedAt });

  const [draftId, setDraftId] = useState(saved?.id ?? null);
  const latest = useRef(values);
  const draft = useRef(saved);
  const changed = useRef(false);
  const closed = useRef(false); // Signed or deleted
  const queue = useRef(Promise.resolve());
  const timer = useRef(null);

  // One save at a time, always with the newest text
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const next = queue.current.then(async () => {
      if (!changed.current || closed.current) return;
      changed.current = false;
      setStatus({ state: 'saving' });
      try {
        const { day, time, content } = latest.current;
        // While the time is half written, the last valid one is kept
        const consultationAt =
          parseDateTime(day, time) ?? draft.current?.consultationAt ?? new Date().toISOString();
        const body = { content, consultationAt };
        const result = draft.current
          ? await api(`/journal/drafts/${draft.current.id}`, {
              method: 'PUT',
              body: { ...body, version: draft.current.version },
            })
          : await api(`/journal/patients/${patientId}/drafts`, { method: 'POST', body });
        draft.current = result.draft;
        setDraftId(result.draft.id);
        setStatus({ state: 'saved', at: result.draft.updatedAt });
      } catch (error) {
        changed.current = true;
        setStatus({ state: 'failed', error });
        throw error;
      }
    });
    queue.current = next.catch(() => {});
    return next;
  }, [api, patientId]);

  const change = useCallback(
    (next) => {
      latest.current = next;
      changed.current = true;
      setValues(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => flush().catch(() => {}), DELAY_MS);
    },
    [flush]
  );

  // Save at once when leaving the page or the app
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush().catch(() => {});
    });
    return () => {
      subscription.remove();
      flush().catch(() => {});
    };
  }, [flush]);

  // A photo needs a draft to belong to, also when nothing is written yet
  async function ensure() {
    if (!draft.current) changed.current = true;
    await flush();
    return draft.current.id;
  }

  async function sign() {
    if (!parseDateTime(values.day, values.time)) throw Object.assign(new Error(), { code: 'INVALID_CONSULTATION' });
    await flush();
    if (!draft.current) throw Object.assign(new Error(), { code: 'NOTE_EMPTY' });
    const { id, version } = draft.current;
    const { note } = await api(`/journal/drafts/${id}/sign`, { method: 'POST', body: { version } });
    closed.current = true;
    return note;
  }

  async function remove() {
    clearTimeout(timer.current);
    await queue.current;
    if (draft.current) await api(`/journal/drafts/${draft.current.id}`, { method: 'DELETE' });
    closed.current = true;
  }

  return { values, change, status, draftId, ensure, save: flush, sign, remove };
}
