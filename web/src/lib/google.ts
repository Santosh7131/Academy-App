// Signing in with Google in the browser: Google's own button (its sign-in library, loaded from Google only when the server has a
// Google client id) gives an ID token, which goes to POST /auth/google like the phone app's (app/lib/core/google.dart and
// app/lib/features/auth/google_flow.dart). A Google account with no login yet makes one: a tutor's or a student's when the page
// knows which (a sign-up page), else the person is asked. The token is kept in memory only, for that second try.
import { useQuery } from '@tanstack/react-query';
import { api, isApiError } from './api';
import { session } from './session';

export type GoogleRole = 'teacher' | 'student';

/** The Google client id the server checks tokens against, or null while Google sign-in is off (GET /auth/config). */
export function useGoogleClientId() {
  return useQuery({
    queryKey: ['auth-config'],
    queryFn: ({ signal }) => api.get<{ google_client_id: string | null }>('/auth/config', { signal }).then((r) => r.google_client_id ?? null),
    staleTime: 10 * 60_000,
    // Without the answer the page simply shows no Google button.
    retry: 1,
  });
}

/**
 * Signs in with [token], asking whether this is a student or a tutor when the Google account has no login yet and the page did not
 * say. True once signed in; false when the person closed the question. Any other failure is thrown, with the server's message.
 */
export async function googleFlow(
  token: string,
  role: GoogleRole | null,
  ask: () => Promise<GoogleRole | null>,
  signIn: (token: string, role: GoogleRole | null) => Promise<unknown> = (t, r) => session.signInWithGoogle(t, r),
): Promise<boolean> {
  try {
    await signIn(token, role);
    return true;
  } catch (e) {
    if (!(isApiError(e) && e.code === 'no_account')) throw e;
    const chosen = await ask();
    if (!chosen) return false;
    await signIn(token, chosen);
    return true;
  }
}

// ---------------------------------------------------------------- Google's library

type Credential = { credential?: string };
type ButtonOptions = {
  type: 'standard';
  theme: 'outline' | 'filled_black';
  size: 'large';
  text: 'continue_with' | 'signup_with';
  shape: 'rectangular';
  logo_alignment: 'left';
  width: number;
};
type Gis = {
  initialize(o: { client_id: string; callback: (r: Credential) => void; auto_select: boolean; ux_mode: 'popup'; itp_support: boolean }): void;
  renderButton(el: HTMLElement, o: ButtonOptions): void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: Gis } };
  }
}

const LIBRARY = 'https://accounts.google.com/gsi/client';
let loading: Promise<Gis> | null = null;

/** Google's sign-in library, loaded once. A failed load is forgotten, so the next page that needs it tries again. */
function loadLibrary(): Promise<Gis> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<Gis>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = LIBRARY;
    s.async = true;
    s.onload = () => {
      const gis = window.google?.accounts?.id;
      if (gis) resolve(gis);
      else reject(new Error('Google sign-in did not load.'));
    };
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error('Google sign-in did not load.'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

// The library takes one setup per page: it is set up once, and whichever page shows the button now gets the tokens.
let setUpFor: string | null = null;
let receiver: ((token: string) => void) | null = null;

/**
 * Draws Google's button into [el], [width] pixels wide (Google allows 200 to 400), and hands each token it gives to [onToken].
 * Returns a function that stops handing tokens to this page.
 */
export async function showGoogleButton(
  el: HTMLElement,
  clientId: string,
  o: { dark: boolean; text: ButtonOptions['text']; width: number },
  onToken: (token: string) => void,
): Promise<() => void> {
  const gis = await loadLibrary();
  if (setUpFor !== clientId) {
    gis.initialize({
      client_id: clientId,
      callback: (r) => r.credential && receiver?.(r.credential),
      auto_select: false,
      ux_mode: 'popup',
      itp_support: true,
    });
    setUpFor = clientId;
  }
  receiver = onToken;
  gis.renderButton(el, {
    type: 'standard',
    theme: o.dark ? 'filled_black' : 'outline',
    size: 'large',
    text: o.text,
    shape: 'rectangular',
    logo_alignment: 'left',
    width: Math.round(Math.min(400, Math.max(200, o.width))),
  });
  return () => {
    if (receiver === onToken) receiver = null;
  };
}
