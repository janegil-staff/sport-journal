// apps/mobile/src/components/useLoad.js
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useApi } from '../context/session';

// Gets one or more API paths each time the screen is shown. reload() gets them again.
export function useLoad(...paths) {
  const api = useApi();
  const [state, setState] = useState({ data: null, error: null });
  const [round, setRound] = useState(0);
  const key = paths.join(' ');

  useFocusEffect(
    useCallback(() => {
      let current = true;
      Promise.all(key.split(' ').map((path) => api(path)))
        .then((data) => current && setState({ data, error: null }))
        .catch((error) => current && setState({ data: null, error }));
      return () => {
        current = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api, key, round])
  );
  return { ...state, reload: () => setRound((value) => value + 1) };
}
