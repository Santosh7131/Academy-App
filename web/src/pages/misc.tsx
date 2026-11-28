// The pages around the others: the moment the app checks the saved login, a version the server no longer takes, an address with
// no page, and a page that broke.
import type { ReactNode } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { BrandMark, Page, useTitle } from '@/components/page';
import { Button, buttonVariants } from '@/components/ui/button';
import { homeOf, useSession } from '@/lib/session';

/** While the saved login is checked: the mark alone, so nothing flashes. */
export function Boot() {
  return (
    <div className="grid min-h-dvh place-items-center" aria-busy="true" aria-label="Opening AnyTutor">
      <BrandMark className="size-9" />
    </div>
  );
}

function Plain({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  useTitle(title);
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <main className="flex max-w-md flex-col items-start gap-4">
        <BrandMark />
        <div>
          <h1 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">{title}</h1>
          <p className="mt-1.5 text-muted-foreground">{body}</p>
        </div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </main>
    </div>
  );
}

/** The server said this version is too old (426): loading the page again fetches the newest one. */
export function UpdatePage() {
  return (
    <Plain title="AnyTutor has been updated" body="This page is an older version. Load the newest one to carry on; nothing you saved is lost.">
      <Button onClick={() => location.reload()}>Load the newest version</Button>
    </Plain>
  );
}

export function NotFound() {
  const s = useSession();
  return (
    <Page>
      <div className="flex max-w-md flex-col items-start gap-4 py-10">
        <div>
          <h1 className="text-2xl font-[650] leading-tight tracking-[-0.02em]">There is no page here</h1>
          <p className="mt-1.5 text-muted-foreground">The link may be old, or the page may have moved.</p>
        </div>
        <Link to={s.signedIn ? homeOf(s.user?.role) : '/login'} className={buttonVariants({ variant: 'outline' })}>
          Go to Home
        </Link>
      </div>
    </Page>
  );
}

/** A page that threw: say so plainly, and offer a way back. The error itself stays in the browser's console. */
export function CrashPage() {
  const e = useRouteError();
  if (isRouteErrorResponse(e) && e.status === 404) return <NotFound />;
  console.error(e);
  return (
    <Plain title="Something went wrong" body="This page hit a problem. Loading it again usually fixes it.">
      <Button onClick={() => location.reload()}>Load the page again</Button>
      <a href="#/" className={buttonVariants({ variant: 'outline' })}>
        Go to Home
      </a>
    </Plain>
  );
}
