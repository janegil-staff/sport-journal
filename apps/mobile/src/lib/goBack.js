// apps/mobile/src/lib/goBack.js
import { router } from 'expo-router';

// Back to the page before, or to the patient when the page was opened directly
export function goBackTo(patientId) {
  if (router.canGoBack()) router.back();
  else router.replace({ pathname: '/patients/[id]', params: { id: patientId } });
}
