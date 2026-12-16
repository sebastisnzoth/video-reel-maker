export interface NeonUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthSessionResponse {
  configured: boolean;
  host: string | null;
  user: NeonUser | null;
}

export interface ApiErrorPayload {
  error?: { message?: string } | string;
  message?: string;
}

function readErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const obj = payload as ApiErrorPayload;
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
  if (obj.error && typeof obj.error === 'object' && typeof obj.error.message === 'string') {
    return obj.error.message;
  }
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(
      readErrorMessage(data, `Error de comunicación con Neon API (HTTP ${response.status}).`),
    );
  }

  return data as T;
}
