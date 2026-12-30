// src/api/client.js
import { API_URL } from '../config';

export class ApiError extends Error {
  constructor(code, data = {}) {
    super(code);
    this.code = code;
    this.data = data;
  }
}

export async function request(path, { method = 'GET', body, token } = {}) {
  if (!API_URL) throw new ApiError('NOT_CONFIGURED');

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('NETWORK');
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.code ?? 'UNKNOWN', data);
  return data;
}
