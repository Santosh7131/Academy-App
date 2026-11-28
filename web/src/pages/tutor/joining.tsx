// Getting students in: the tuition's join code and each group's and course's link to send them (Invite students), and the students
// who asked, waiting to be let in or declined (Join requests). Students make their own logins; this is how a tuition gets them.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/overlays';
import { api, ApiError, messageOf } from '@/lib/api';
import { className, groupName, parseTime, relative } from '@/lib/format';
import { useSession } from '@/lib/session';
import { invitation, useJoinRequests, useRefreshTeacher, useSubjects, useTeacherHome, useTuitionInfo, type CodeRequest, type LinkRequest } from '@/lib/teacher';
import { InviteDialog, type LinkTarget } from './class-page';

const asked = (at: string) => `asked ${relative(parseTime(at)!)}`;

/** Lets in a student who typed the join code: the tutor chooses their class and what they study here. */
function LetIn({ r, onClose }: { r: CodeRequest | null; onClose: () => void }) {
  const s = useSession();
  const subjects = useSubjects();
  const refresh = useRefreshTeacher();
  const [cls, setCls] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setCls('');
    setChosen([]);
    setError(null);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!r || busy) return;
    const level = cls || (r.class_level != null ? String(r.class_level) : '');
    if (!level || !chosen.length) return setError('Choose a class and at least one subject.');
    setBusy(true);
    setError(null);
    try {
      await api.post(`/teacher/join-requests/${r.id}/accept`, { class_level: Number(level), subject_ids: chosen });
      await refresh();
      reset();
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const value = cls || (r?.class_level != null ? String(r.class_level) : '');
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && (reset(), onClose())}>
      <DialogContent title={`Let ${r?.display_name ?? 'them'} in`} description="Choose their class and what they study here.">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field id="li-cls" label="Class">
            <Select id="li-cls" value={value} onChange={(e) => (setCls(e.target.value), setError(null))}>
              <option value="" disabled>
                Choose a class
              </option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Class {i + 1}
                </option>
              ))}
              {s.levels.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[0.875rem] font-medium">Subjects</legend>
            {subjects.isPending ? (
              <LoadingRows rows={2} className="p-0" />
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {(subjects.data ?? []).map((x) => {
                  const on = chosen.includes(x.id);
                  return (
                    <label key={x.id} className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-accent has-[:checked]:border-foreground">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => (setChosen(on ? chosen.filter((c) => c !== x.id) : [...chosen, x.id]), setError(null))}
                        className="size-4 accent-[var(--primary)]"
                      />
                      {x.name}
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
          {value && chosen.length > 0 && (
            <p className="text-[0.875rem] text-muted-foreground">
              Joins{' '}
              {chosen
                .map((id) => subjects.data?.find((x) => x.id === id)?.name)
                .filter(Boolean)
                .map((name) => groupName(Number(value), name!, s.levels))
                .join(', ')}
              .
            </p>
          )}
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} className="mt-1">
            {busy ? 'Letting them in…' : `Let ${r?.display_name.split(' ')[0] ?? 'them'} in`}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Row({ name, username, meta, children }: { name: string; username: string; meta: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
      <span className="min-w-0">
        <span className="block truncate font-[550] leading-snug">{name}</span>
        <span className="block truncate text-[0.875rem] leading-snug text-muted-foreground">
          {username} · {meta}
        </span>
      </span>
      <span className="flex shrink-0 gap-2">{children}</span>
    </li>
  );
}

export function RequestsPage() {
  useTitle('Join requests');
  const s = useSession();
  const q = useJoinRequests();
  const refresh = useRefreshTeacher();
  const [letting, setLetting] = useState<CodeRequest | null>(null);
  const [declining, setDeclining] = useState<{ kind: 'code' | 'link'; id: string; name: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const d = q.data;
  const links = d?.link_requests ?? [];
  const codes = d?.requests ?? [];

  const act = async (key: string, what: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await what();
      await refresh();
      setNotice(done);
      setDeclining(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const letLinkIn = (r: LinkRequest) => act(r.id, () => api.post(`/teacher/link-requests/${r.id}/accept`), `${r.display_name} is in ${r.label}.`);
  const letAllIn = () =>
    act(
      'all',
      async () => {
        const res = await api.post<{ accepted: number; left: { name: string; reason: string }[] }>('/teacher/link-requests/accept-all');
        if (res.left.length) throw new ApiError(0, 'left', res.left.map((l) => `${l.name}: ${l.reason}`).join(' '));
      },
      'Everyone who asked with a link is in.',
    );

  return (
    <Page className="max-w-4xl">
      <PageHead
        title="Join requests"
        lead="Students wait here until you let them in."
        actions={
          <Link to="/t/invite" className={buttonVariants({ variant: 'outline' })}>
            <Icon name="link-line" className="size-4" />
            Invite students
          </Link>
        }
      />
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && !declining && <Notice>{error}</Notice>}
      {q.isPending ? (
        <Card>
          <LoadingRows rows={3} />
        </Card>
      ) : !d ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        </Card>
      ) : !links.length && !codes.length ? (
        <Card>
          <EmptyState icon="user-add-line" title="No requests">
            When a student opens a group's or course's link, or types your join code, they wait here until you let them in.
          </EmptyState>
        </Card>
      ) : (
        <>
          {links.length > 0 && (
            <Card aria-label="Asked with a link">
              <CardHead title="Asked with a link">
                <Button size="sm" busy={busy === 'all'} onClick={() => void letAllIn()}>
                  Let all {links.length} in
                </Button>
              </CardHead>
              <ul>
                {links.map((r) => (
                  <Row key={r.id} name={r.display_name} username={r.username} meta={`for ${r.label} · ${asked(r.asked_at)}`}>
                    <Button size="sm" busy={busy === r.id} onClick={() => void letLinkIn(r)}>
                      Let in
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeclining({ kind: 'link', id: r.id, name: r.display_name })}>
                      Decline
                    </Button>
                  </Row>
                ))}
              </ul>
            </Card>
          )}
          {codes.length > 0 && (
            <Card aria-label="Asked with your join code">
              <CardHead title="Asked with your join code">
                <Count n={codes.length} />
              </CardHead>
              <ul>
                {codes.map((r) => (
                  <Row key={r.id} name={r.display_name} username={r.username} meta={`${r.class_level == null ? 'no class yet' : className(r.class_level, s.levels)} · ${asked(r.asked_at)}`}>
                    <Button size="sm" onClick={() => setLetting(r)}>
                      Let in
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeclining({ kind: 'code', id: r.id, name: r.display_name })}>
                      Decline
                    </Button>
                  </Row>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
      <LetIn r={letting} onClose={() => setLetting(null)} />
      <ConfirmDialog
        open={!!declining}
        onOpenChange={(o) => (!o && setDeclining(null), setError(null))}
        title={`Decline ${declining?.name ?? 'this request'}?`}
        confirm="Decline"
        destructive
        busy={!!busy}
        error={error}
        onConfirm={() =>
          declining &&
          void act(
            declining.id,
            () => api.post(declining.kind === 'link' ? `/teacher/link-requests/${declining.id}/decline` : `/teacher/join-requests/${declining.id}/decline`),
            `Declined ${declining.name}.`,
          )
        }
      >
        <p>They are not let in. They can ask again with the code or a link.</p>
      </ConfirmDialog>
    </Page>
  );
}

export function InvitePage() {
  useTitle('Invite students');
  const s = useSession();
  const t = useTuitionInfo();
  const home = useTeacherHome();
  const [target, setTarget] = useState<LinkTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const info = t.data;
  const message = info ? invitation(info) : '';
  const targets: LinkTarget[] = [
    ...(home.data?.groups ?? []).map((g) => ({ kind: 'group' as const, cls: g.class_level, subjectId: g.subject_id, label: groupName(g.class_level, g.subject, s.levels) })),
    ...(home.data?.courses ?? []).map((c) => ({ kind: 'course' as const, id: c.id, label: c.name })),
  ];

  return (
    <Page className="max-w-4xl">
      <PageHead title="Invite students" lead="Students make their own account, then ask to join. You let them in from Join requests." />
      {notice && <Notice tone="success">{notice}</Notice>}
      <Card aria-label="Join code">
        <CardHead title="Your join code" />
        {t.isPending ? (
          <LoadingRows rows={2} />
        ) : !info ? (
          <ErrorState error={t.error} onRetry={() => void t.refetch()} />
        ) : (
          <div className="flex flex-col gap-4 border-t border-border px-4 py-5 desk:flex-row desk:items-center desk:justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-3xl font-semibold tracking-[0.18em] tabular-nums">{info.join_code_shown}</span>
              <span className="text-[0.875rem] text-muted-foreground">
                {info.join_open ? 'Anyone with this code can ask to join. You choose their class when you let them in.' : 'Joining is closed right now.'}
              </span>
            </div>
            <Button
              variant="outline"
              onClick={() =>
                void navigator.clipboard.writeText(message).then(
                  () => setNotice('Invitation copied. Paste it into a message to your students.'),
                  () => setNotice(null),
                )
              }
            >
              <Icon name="copy-line" className="size-4" />
              Copy an invitation
            </Button>
          </div>
        )}
      </Card>
      <Card aria-label="Links">
        <CardHead title="A link for each group and course">
          <Count n={targets.length} />
        </CardHead>
        <p className="border-t border-border px-4 pt-3 text-sm text-muted-foreground">A student who opens a group's link, or scans its QR code, asks to join that group, so they need no class chosen.</p>
        {targets.length ? (
          <ul className="mt-3">
            {targets.map((x) => (
              <li key={x.kind === 'group' ? `${x.cls}:${x.subjectId}` : x.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground">
                    <Icon name={x.kind === 'group' ? 'group-line' : 'book-line'} />
                  </span>
                  <span className="truncate font-[550]">{x.label}</span>
                </span>
                <Button variant="outline" size="sm" onClick={() => setTarget(x)}>
                  <Icon name="qrcode-line" className="size-4" />
                  Link and QR code
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground">
            No groups or courses yet.{' '}
            <Link to="/t/classes" className="font-medium text-foreground underline underline-offset-4">
              Add one
            </Link>{' '}
            to get its link.
          </p>
        )}
      </Card>
      {target && <InviteDialog target={target} open onOpenChange={(o) => !o && setTarget(null)} />}
    </Page>
  );
}
