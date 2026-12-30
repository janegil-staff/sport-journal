// apps/mobile/src/components/useSave.js
import { useState } from 'react';

// Runs something once at a time. saving stays on when it works, because the page then closes.
export function useSave() {
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function run(action) {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      await action();
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  }
  return { error, saving, run };
}
