// Talks to the AnyTutor API the way the Android app does (app/lib/core/api.dart and device.dart): the same headers, so the server
// treats both apps alike, and the same error shape ({ error: { code, message } }), turned into an ApiError whose message is
// written for the person using the app.

declare const __APP_VERSION__: string;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/** The message to show for anything a call threw. */
export const messageOf = (e: unknown): string =>
  e instanceof ApiError ? e.message : 'Something went wrong. Try again.';

/** Where the API lives: set at build time for a deployed app (VITE_API_BASE); on this PC the dev server passes /api on. */
const BASE: string = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || '/api';

const INSTALL_KEY = 'anytutor.install';
let memoryInstall: string | null = null;

/** A random id kept in this browser for this site, as a phone keeps one per install. */
function installId(): string {
  const make = () => {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  };
  try {
    let id = localStorage.getItem(INSTALL_KEY);
    if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = make();
      localStorage.setItem(INSTALL_KEY, id);
    }
    return id;
  } catch {
    // A browser that keeps nothing for the site: one id for as long as the page is open.
    return (memoryInstall ??= make());
  }
}

/** "Chrome on Windows", for the developer's admin app, as the Android app sends its phone's model. */
export function browserLabel(agent = navigator.userAgent): string {
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\/|Opera/.test(agent)
      ? 'Opera'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : /Chrome\//.test(agent)
          ? 'Chrome'
          : /Safari\//.test(agent)
            ? 'Safari'
            : 'A browser';
  const os = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(agent)
      ? 'iOS'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Mac OS/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

let token: string | null = null;
let tuitionId: string | null = null;

/** The signed-in person's token and the tuition the calls are for (x-tuition), kept by lib/session.ts. */
export function setAuth(nextToken: string | null, nextTuition: string | null) {
  token = nextToken;
  tuitionId = nextTuition;
}

/** What the session does when the server says the person is signed out, left a tuition, or needs a newer app. */
export const apiHooks: { signedOut?: () => void; tuitionGone?: () => void; updateRequired?: () => void } = {};

export type CallOptions = { timeoutMs?: number; signal?: AbortSignal };

function headers(json: boolean): Record<string, string> {
  const h: Record<string, string> = {
    'x-app': `tuition_app/${__APP_VERSION__}`,
    'x-os': 'web',
    'x-device': browserLabel(),
    'x-install-id': installId(),
  };
  if (token) h.authorization = `Bearer ${token}`;
  if (tuitionId) h['x-tuition'] = tuitionId;
  if (json) h['content-type'] = 'application/json';
  return h;
}

async function call<T>(method: string, path: string, body?: unknown, opts: CallOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30_000);
  const outside = opts.signal;
  const onAbort = () => controller.abort();
  outside?.addEventListener('abort', onAbort);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: headers(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (outside?.aborted) throw new ApiError(0, 'cancelled', 'Stopped.');
    if (controller.signal.aborted) throw new ApiError(0, 'timeout', 'AnyTutor took too long to answer. Try again.');
    throw new ApiError(0, 'offline', "Can't reach AnyTutor. Check your internet connection, then try again.");
  } finally {
    clearTimeout(timer);
    outside?.removeEventListener('abort', onAbort);
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const code: string = data?.error?.code ?? `http_${res.status}`;
    const message: string = data?.error?.message ?? (res.status >= 500 ? 'AnyTutor had a problem. Try again in a moment.' : 'Something went wrong. Try again.');
    if (res.status === 401 && code === 'signed_out' && token) apiHooks.signedOut?.();
    if (res.status === 403 && code === 'not_a_member') apiHooks.tuitionGone?.();
    if (res.status === 426 && code === 'update_required') apiHooks.updateRequired?.();
    throw new ApiError(res.status, code, message);
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string, opts?: CallOptions) => call<T>('GET', path, undefined, opts),
  post: <T = any>(path: string, body: unknown = {}, opts?: CallOptions) => call<T>('POST', path, body, opts),
  put: <T = any>(path: string, body: unknown = {}, opts?: CallOptions) => call<T>('PUT', path, body, opts),
  patch: <T = any>(path: string, body: unknown = {}, opts?: CallOptions) => call<T>('PATCH', path, body, opts),
  del: <T = any>(path: string, opts?: CallOptions) => call<T>('DELETE', path, undefined, opts),
};

/**
 * Sends a file straight to storage with the upload link the server handed out, reporting the bytes sent so far. Storage answers
 * with its own status, not the API's error shape.
 */
export function putToStorage(url: string, file: Blob, contentType: string, onProgress?: (sent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('content-type', contentType);
    xhr.upload.onprogress = (e) => onProgress?.(e.loaded);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'upload_failed', 'The upload did not go through. Try again.'));
    xhr.onerror = () => reject(new ApiError(0, 'upload_failed', 'The upload did not go through. Check your internet connection, then try again.'));
    xhr.send(file);
  });
}
