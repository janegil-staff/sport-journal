// apps/admin/src/lib/api.js
// Only this server talks to the API. The session token stays in an httpOnly
// cookie, where scripts in the browser can't read it.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

const COOKIE = 'session';

export class ApiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export async function saveSession(token) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function api(path, { method = 'GET', body, token } = {}) {
  const session = token ?? (await cookies()).get(COOKIE)?.value;
  const clientIp = (await headers()).get('x-forwarded-for')?.split(',')[0].trim();

  let response;
  try {
    response = await fetch(`${process.env.API_URL}${path}`, {
      method,
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': process.env.INTERNAL_KEY ?? '',
        ...(clientIp && { 'X-Client-Ip': clientIp }),
        ...(session && { Authorization: `Bearer ${session}` }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('NETWORK');
  }

  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  if (data?.code === 'NOT_SIGNED_IN') redirect(session ? '/sign-in?expired=1' : '/sign-in');
  throw new ApiError(data?.code ?? 'UNKNOWN');
}

// Runs a form action and turns API errors into something the form can show
export async function attempt(action) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ApiError) return { error: error.code };
    throw error; // Includes redirects, which Next.js handles
  }
}
