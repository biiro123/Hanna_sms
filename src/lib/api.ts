import type { AuthUser } from '../shared/types.ts';
import {
  enqueueOfflineMutation,
  getCachedApiResponse,
  prefetchOfflineCoreData,
  setCachedApiResponse,
  syncOfflineQueue,
} from './offlineSync.ts';

const AUTH_STORAGE_KEY = 'hanna_auth_session_v1';

interface StoredAuthSession {
  token: string;
  user: AuthUser;
}

function readStoredSession(): StoredAuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuthSession;
    if (parsed && typeof parsed.token === 'string' && parsed.user && typeof parsed.user.username === 'string') {
      return parsed;
    }
  } catch {
    // ignore corrupted storage
  }
  return null;
}

let memoryAuthToken: string | null = readStoredSession()?.token ?? null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
  if (!token && typeof window !== 'undefined') {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export function saveAuthSession(token: string, user: AuthUser): void {
  memoryAuthToken = token;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user }));
    } catch {
      // ignore
    }
  }
  void prefetchOfflineCoreData(user, token);
}

export function getStoredAuthSession(): StoredAuthSession | null {
  return readStoredSession();
}

export function clearAuthSession(): void {
  memoryAuthToken = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function triggerOfflineSync(): Promise<{
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
}> {
  return syncOfflineQueue(memoryAuthToken);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('load failed')
    );
  }
  return false;
}

const NON_QUEUEABLE_AUTH_PATHS = new Set(['/api/auth/login', '/api/auth/setup', '/api/auth/logout']);

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const basePath = path.split('?')[0];
  const isMutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const bodyStr = typeof options.body === 'string' ? options.body : null;

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  // Fast path when browser reports offline
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (method === 'GET') {
      const cached = await getCachedApiResponse<T>(path);
      if (cached !== null) return cached;
      throw new ApiError('You are offline and this screen has not been cached yet.', 503);
    }

    if (isMutating && !NON_QUEUEABLE_AUTH_PATHS.has(basePath)) {
      return enqueueOfflineMutation<T>(path, method as 'POST' | 'PUT' | 'PATCH' | 'DELETE', bodyStr);
    }

    if (basePath === '/api/auth/logout') {
      return { ok: true } as T;
    }

    throw new ApiError('Internet connection is required to sign in or set up accounts.', 503);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
    });
  } catch (err) {
    if (isNetworkFailure(err)) {
      if (method === 'GET') {
        const cached = await getCachedApiResponse<T>(path);
        if (cached !== null) return cached;
      } else if (isMutating && !NON_QUEUEABLE_AUTH_PATHS.has(basePath)) {
        return enqueueOfflineMutation<T>(path, method as 'POST' | 'PUT' | 'PATCH' | 'DELETE', bodyStr);
      } else if (basePath === '/api/auth/logout') {
        return { ok: true } as T;
      }
    }
    throw new ApiError(
      err instanceof Error ? err.message : 'Unable to reach server. Please check your connection.',
      503
    );
  }

  // If gateway/proxy/service-worker signals temporary offline status
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    if (method === 'GET') {
      const cached = await getCachedApiResponse<T>(path);
      if (cached !== null) return cached;
    } else if (isMutating && !NON_QUEUEABLE_AUTH_PATHS.has(basePath)) {
      return enqueueOfflineMutation<T>(path, method as 'POST' | 'PUT' | 'PATCH' | 'DELETE', bodyStr);
    }
  }

  const text = await response.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new ApiError(errMsg, response.status);
  }

  if (method === 'GET') {
    await setCachedApiResponse(path, data);
  }

  return data as T;
}

export async function apiFetchBlob(path: string): Promise<Blob> {
  const headers = new Headers();
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const response = await fetch(path, { headers });
  if (!response.ok) {
    throw new ApiError(`Failed to load file (${response.status})`, response.status);
  }
  return response.blob();
}
