// apps/admin/src/app/.well-known/apple-app-site-association/route.js
// Apple reads this to see that the iPhone app belongs to this address
import { loadApps } from '@/lib/apps';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { appleApps } = await loadApps();
  return Response.json({ webcredentials: { apps: appleApps } });
}
