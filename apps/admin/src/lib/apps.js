// apps/admin/src/lib/apps.js
// Which apps may use passkeys for this web address. The API has the settings.
import 'server-only';

export async function loadApps() {
  const response = await fetch(`${process.env.API_URL}/passkeys/apps`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  return response.json();
}
