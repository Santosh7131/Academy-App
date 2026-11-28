// "Continue with Google" above a log-in or sign-up form, and "or" under it: shown only once the server has a Google client id, and
// only when Google's library has loaded. A Google account with no login yet is asked whether it is a student's or a tutor's,
// unless the page already knows (a sign-up page).
import { useEffect, useRef, useState } from 'react';
import { LoadingRows } from '@/components/page';
import { Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/overlays';
import { messageOf } from '@/lib/api';
import { googleFlow, showGoogleButton, useGoogleClientId, type GoogleRole } from '@/lib/google';
import { isDark } from '@/lib/theme';

export function GoogleSignIn({ role = null, text = 'continue_with' }: { role?: GoogleRole | null; text?: 'continue_with' | 'signup_with' }) {
  const config = useGoogleClientId();
  const clientId = config.data ?? null;
  const slot = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The answer to "student or tutor?", waited for by the sign-in under way.
  const [asking, setAsking] = useState<((r: GoogleRole | null) => void) | null>(null);

  useEffect(() => {
    const el = slot.current;
    if (!clientId || !el) return;
    let live = true;
    let stop: (() => void) | null = null;
    const onToken = (token: string) => {
      setError(null);
      setBusy(true);
      googleFlow(token, role, () => new Promise<GoogleRole | null>((resolve) => setAsking(() => resolve)))
        .catch((e) => setError(messageOf(e)))
        .finally(() => setBusy(false));
    };
    const dark = isDark();
    showGoogleButton(el, clientId, { dark, text, width: el.clientWidth }, onToken).then(
      (s) => (live ? (stop = s) : s()),
      // Google's library could not load (no connection, or blocked): the form below still works.
      () => live && setUnavailable(true),
    );
    return () => {
      live = false;
      stop?.();
    };
  }, [clientId, role, text]);

  if (!clientId || unavailable) return null;

  const answer = (r: GoogleRole | null) => {
    asking?.(r);
    setAsking(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Google draws its button here, in its own frame. */}
      <div ref={slot} className="flex min-h-10 w-full justify-center" />
      {busy && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          Signing in with Google…
        </p>
      )}
      {error && <Notice>{error}</Notice>}
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" aria-hidden />
        or
        <span className="h-px flex-1 bg-border" aria-hidden />
      </div>
      <Dialog open={!!asking} onOpenChange={(o) => !o && answer(null)}>
        <DialogContent title="New here?" description="This Google account has no login yet. Are you a student or a tutor?">
          <div className="flex flex-col gap-2">
            <Button size="lg" onClick={() => answer('student')}>
              I am a student
            </Button>
            <Button size="lg" variant="outline" onClick={() => answer('teacher')}>
              I am a tutor
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Google's button once more, for a fresh token that says this is the same Google account: what a login made with Google gives, in
 * place of a password, before something is deleted for good (a student's account, or a tuition). [what] names that thing for when
 * Google cannot be reached.
 */
export function GoogleAgain({ onToken, what }: { onToken: (token: string) => void; what: string }) {
  const config = useGoogleClientId();
  const clientId = config.data ?? null;
  const slot = useRef<HTMLDivElement>(null);
  const handler = useRef(onToken);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    handler.current = onToken;
  });
  useEffect(() => {
    const el = slot.current;
    if (!clientId || !el) return;
    let live = true;
    let stop: (() => void) | null = null;
    showGoogleButton(el, clientId, { dark: isDark(), text: 'continue_with', width: el.clientWidth }, (t) => handler.current(t)).then(
      (s) => (live ? (stop = s) : s()),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      stop?.();
    };
  }, [clientId]);

  if (config.isPending) return <LoadingRows rows={1} />;
  if (!clientId || failed) return <Notice tone="warning">Google can't be reached from here right now, so {what} can't be deleted. Try again later.</Notice>;
  return <div ref={slot} className="flex min-h-11 w-full justify-center" />;
}
