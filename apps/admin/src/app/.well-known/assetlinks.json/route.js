// apps/admin/src/app/.well-known/assetlinks.json/route.js
// Google reads this to see that the Android app belongs to this address
import { loadApps } from '@/lib/apps';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { androidPackage, androidCertificates } = await loadApps();
  if (!androidCertificates.length) return Response.json([]);
  return Response.json([
    {
      relation: ['delegate_permission/common.get_login_creds', 'delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: androidPackage,
        sha256_cert_fingerprints: androidCertificates,
      },
    },
  ]);
}
