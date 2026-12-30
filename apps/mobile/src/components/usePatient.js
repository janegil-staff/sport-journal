// apps/mobile/src/components/usePatient.js
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useApi } from '../context/session';

// Loads the patient each time the screen is shown
export function usePatient(id) {
  const api = useApi();
  const [state, setState] = useState({ patient: null, error: null });

  useFocusEffect(
    useCallback(() => {
      let current = true;
      api(`/patients/${encodeURIComponent(id)}`)
        .then(({ patient }) => current && setState({ patient, error: null }))
        .catch((error) => current && setState({ patient: null, error }));
      return () => {
        current = false;
      };
    }, [api, id])
  );
  return state;
}
