// A group's or course's Library tab: its sections, each with its files, for its students to read and download. The tutor adds
// sections and files (PDFs and photos, up to 100 MB each, dropped on a section or chosen), renames, moves and deletes them. Files go
// up in the background (lib/library.ts) and show to students once they have arrived in full. The phone app's LibraryTab
// (app/lib/features/teacher/library_tab.dart).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows } from '@/components/page';
import { Card, CardHead, Count, Notice, Progress } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ConfirmDialog, Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { count, parseTime, shortDate } from '@/lib/format';
import {
  ACCEPTED,
  MAX_FILE_BYTES,
  openFile,
  SECTION_SUGGESTIONS,
  shelfKey,
  shelfPath,
  sizeLabel,
  splitName,
  typeOf,
  uploads,
  useUploads,
  type LibFile,
  type Section,
  type Shelf,
  type ShelfRef,
  type UploadJob,
} from '@/lib/library';
import { useSession } from '@/lib/session';
import { useRefreshTeacher } from '@/lib/teacher';

type Naming = { kind: 'new-section' } | { kind: 'rename-section'; section: Section } | { kind: 'rename-file'; file: LibFile };
type Asking = { kind: 'delete-section'; section: Section } | { kind: 'delete-file'; file: LibFile } | { kind: 'move-file'; file: LibFile };

export function LibraryTab({ shelf, className }: { shelf: ShelfRef; className: string }) {
  const s = useSession();
  const qc = useQueryClient();
  const refreshTeacher = useRefreshTeacher();
  const key = ['teacher', s.tuitionId, 'library', shelfKey(shelf)];
  const page = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.get<{ library: Shelf }>(shelfPath(shelf), { signal }).then((r) => r.library),
    enabled: !!s.tuitionId,
  });
  const jobs = useUploads(shelfKey(shelf));
  const finished = useSyncExternalStore(uploads.subscribe, uploads.doneCount);
  const [query, setQuery] = useState('');
  const [naming, setNaming] = useState<Naming | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A file that finished going up shows on the shelf.
  const seen = useRef(finished);
  useEffect(() => {
    if (finished !== seen.current) {
      seen.current = finished;
      void qc.invalidateQueries({ queryKey: key });
      void refreshTeacher();
    }
  });

  const reload = async () => {
    await qc.invalidateQueries({ queryKey: key });
    void refreshTeacher();
  };
  const act = async (what: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError(null);
    try {
      await what();
      await reload();
      setNaming(null);
      setAsking(null);
      setNotice(done ?? null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  /** Puts files on the queue for a section: PDFs and photos up to 100 MB, saying which were left out and why. */
  const add = (section: Section, list: FileList | File[]) => {
    const fine: { file: File; type: string }[] = [];
    const wrong: string[] = [];
    const big: string[] = [];
    for (const f of Array.from(list)) {
      const type = typeOf(f);
      if (!type) wrong.push(f.name);
      else if (f.size > MAX_FILE_BYTES) big.push(f.name);
      else if (f.size > 0) fine.push({ file: f, type });
    }
    if (fine.length) uploads.add(shelfKey(shelf), section.id, fine);
    const left = [
      wrong.length && `${wrong.join(', ')} ${wrong.length === 1 ? 'is not a PDF or a photo' : 'are not PDFs or photos'}.`,
      big.length && `${big.join(', ')} ${big.length === 1 ? 'is' : 'are'} over 100 MB.`,
    ].filter(Boolean);
    setError(left.length ? `Left out: ${left.join(' ')}` : null);
    setNotice(null);
  };

  const d = page.data;
  if (page.isPending) return <Card><LoadingRows rows={3} /></Card>;
  if (!d) return <Card><ErrorState error={page.error} onRetry={() => void page.refetch()} /></Card>;

  const sections = d.sections;
  const q = query.trim().toLowerCase();
  const found = q ? sections.flatMap((sec) => sec.files.filter((f) => f.name.toLowerCase().includes(q)).map((f) => ({ f, sec }))) : [];
  const sending = jobs.some((j) => j.state === 'waiting' || j.state === 'sending');

  const order = (ids: string[], at: number, by: number) => {
    const next = [...ids];
    const [x] = next.splice(at, 1);
    next.splice(at + by, 0, x);
    return next;
  };
  const moveSection = (at: number, by: number) =>
    void act(() => api.put(`${shelfPath(shelf)}/sections/order`, { ids: order(sections.map((x) => x.id), at, by) }));
  const moveFile = (sec: Section, at: number, by: number) =>
    void act(() => api.put(`/teacher/library/sections/${sec.id}/files/order`, { ids: order(sec.files.map((x) => x.id), at, by) }));

  const fileRow = (f: LibFile, sec: Section, at: number, where?: string) => (
    <li key={f.id} className="flex items-center gap-3 border-t border-border px-4 py-2 hover:bg-accent">
      <Icon name={f.kind === 'pdf' ? 'pdf-line' : 'pic-line'} className="size-5 shrink-0 text-muted-foreground" />
      <button
        type="button"
        className="min-w-0 flex-1 cursor-pointer text-left"
        onClick={() => void openFile(`/teacher/library/files/${f.id}/url`).catch((e) => setError(messageOf(e)))}
      >
        <span className="block truncate font-[550]">{f.name}</span>
        <span className="block truncate text-[0.875rem] text-muted-foreground">
          {[where, sizeLabel(f.size_bytes), `added ${shortDate(parseTime(f.created_at)!)}`].filter(Boolean).join(' · ')}
        </span>
      </button>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Options for ${f.name}`} />}>
          <Icon name="more-2-line" />
        </MenuTrigger>
        <MenuContent side="bottom" align="end">
          <MenuItem onClick={() => void openFile(`/teacher/library/files/${f.id}/url`).catch((e) => setError(messageOf(e)))}>
            <Icon name="eye-line" className="size-4 text-muted-foreground" />
            Open
          </MenuItem>
          <MenuItem onClick={() => void openFile(`/teacher/library/files/${f.id}/url`, true).catch((e) => setError(messageOf(e)))}>
            <Icon name="down-line" className="size-4 text-muted-foreground" />
            Download
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={() => (setError(null), setNaming({ kind: 'rename-file', file: f }))}>
            <Icon name="edit-line" className="size-4 text-muted-foreground" />
            Rename
          </MenuItem>
          <MenuItem onClick={() => (setError(null), setAsking({ kind: 'move-file', file: f }))}>
            <Icon name="share-forward-line" className="size-4 text-muted-foreground" />
            Move to another section
          </MenuItem>
          {at > 0 && (
            <MenuItem onClick={() => moveFile(sec, at, -1)}>
              <Icon name="up-line" className="size-4 text-muted-foreground" />
              Move up
            </MenuItem>
          )}
          {at >= 0 && at < sec.files.length - 1 && (
            <MenuItem onClick={() => moveFile(sec, at, 1)}>
              <Icon name="down-line" className="size-4 text-muted-foreground" />
              Move down
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem onClick={() => (setError(null), setAsking({ kind: 'delete-file', file: f }))} className="text-destructive-text">
            <Icon name="delete-line" className="size-4" />
            Delete this file
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );

  return (
    <div className="flex flex-col gap-4">
      {sections.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {d.files > 0 && (
            <div className="relative min-w-0 flex-1 desk:max-w-xs">
              <Icon name="search-line" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search files" placeholder="Search files" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
            </div>
          )}
          <Button variant="outline" className="ml-auto" onClick={() => (setError(null), setNaming({ kind: 'new-section' }))}>
            <Icon name="add-line" className="size-4" />
            Add a section
          </Button>
        </div>
      )}
      {error && !naming && !asking && <Notice>{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {sending && (
        <Notice tone="info">Keep this page open while files are added. Students see a file once it has finished, and are told about it then.</Notice>
      )}

      {!sections.length ? (
        <Card>
          <EmptyState
            icon="book-line"
            title="Nothing here yet"
            action={
              <div className="flex flex-col items-start gap-3">
                <Button onClick={() => (setError(null), setNaming({ kind: 'new-section' }))}>
                  <Icon name="add-line" className="size-4" />
                  Add a section
                </Button>
                <p className="text-[0.875rem] text-muted-foreground">Or start with one of these</p>
                <div className="flex flex-wrap gap-2">
                  {SECTION_SUGGESTIONS.map((n) => (
                    <Button key={n} variant="outline" size="sm" disabled={busy} onClick={() => void act(() => api.post(`${shelfPath(shelf)}/sections`, { name: n }))}>
                      {n}
                    </Button>
                  ))}
                </div>
              </div>
            }
          >
            Add a section, like PDFs or Books, then put files in it. Your students can read and download them, but not change them.
          </EmptyState>
        </Card>
      ) : q ? (
        <Card aria-label="Files found">
          <CardHead title="Files found">
            <Count n={found.length} />
          </CardHead>
          {found.length ? (
            <ul>{found.map(({ f, sec }) => fileRow(f, sec, sec.files.indexOf(f), sec.name))}</ul>
          ) : (
            <p className="border-t border-border px-4 py-6 text-sm text-muted-foreground">No file called that.</p>
          )}
        </Card>
      ) : (
        sections.map((sec, at) => (
          <SectionCard
            key={sec.id}
            section={sec}
            jobs={jobs.filter((j) => j.sectionId === sec.id && j.state !== 'done')}
            onAdd={(files) => add(sec, files)}
            menu={
              <>
                <MenuItem onClick={() => (setError(null), setNaming({ kind: 'rename-section', section: sec }))}>
                  <Icon name="edit-line" className="size-4 text-muted-foreground" />
                  Rename section
                </MenuItem>
                {at > 0 && (
                  <MenuItem onClick={() => moveSection(at, -1)}>
                    <Icon name="up-line" className="size-4 text-muted-foreground" />
                    Move up
                  </MenuItem>
                )}
                {at < sections.length - 1 && (
                  <MenuItem onClick={() => moveSection(at, 1)}>
                    <Icon name="down-line" className="size-4 text-muted-foreground" />
                    Move down
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem onClick={() => (setError(null), setAsking({ kind: 'delete-section', section: sec }))} className="text-destructive-text">
                  <Icon name="delete-line" className="size-4" />
                  Delete section
                </MenuItem>
              </>
            }
          >
            {sec.files.map((f, i) => fileRow(f, sec, i))}
          </SectionCard>
        ))
      )}
      {sections.length > 0 && (
        <p className="text-[0.875rem] text-muted-foreground">
          PDFs and photos, up to 100 MB each. The Library holds up to {sizeLabel(d.quota_bytes)} for the whole tuition; {sizeLabel(d.used_bytes)} is used.
        </p>
      )}

      {naming && (
        <NameDialog
          key={naming.kind + ('section' in naming ? naming.section.id : 'file' in naming ? naming.file.id : '')}
          naming={naming}
          className={className}
          busy={busy}
          error={error}
          onClose={() => setNaming(null)}
          onSave={(name) => {
            if (naming.kind === 'new-section') void act(() => api.post(`${shelfPath(shelf)}/sections`, { name }));
            else if (naming.kind === 'rename-section') void act(() => api.patch(`/teacher/library/sections/${naming.section.id}`, { name }));
            else void act(() => api.patch(`/teacher/library/files/${naming.file.id}`, { name: `${name}${splitName(naming.file.name)[1]}` }));
          }}
        />
      )}
      {asking?.kind === 'delete-section' && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setAsking(null)}
          title={`Delete ${asking.section.name}?`}
          confirm="Delete section"
          destructive
          busy={busy}
          error={error}
          onConfirm={() =>
            void act(
              () => api.del(`/teacher/library/sections/${asking.section.id}${asking.section.files.length ? '?with_files=1' : ''}`),
              `${asking.section.name} is deleted.`,
            )
          }
        >
          <p>
            {asking.section.files.length
              ? `This deletes ${asking.section.name} and ${asking.section.files.length === 1 ? 'its 1 file' : `its ${asking.section.files.length} files`}. Students will not be able to open ${asking.section.files.length === 1 ? 'it' : 'them'} any more. This cannot be undone.`
              : `This deletes the empty section ${asking.section.name}.`}
          </p>
        </ConfirmDialog>
      )}
      {asking?.kind === 'delete-file' && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setAsking(null)}
          title="Delete this file?"
          confirm="Delete file"
          destructive
          busy={busy}
          error={error}
          onConfirm={() => void act(() => api.del(`/teacher/library/files/${asking.file.id}`), `${asking.file.name} is deleted.`)}
        >
          <p>{asking.file.name} will be removed from the Library. Students will not be able to open it any more. This cannot be undone.</p>
        </ConfirmDialog>
      )}
      {asking?.kind === 'move-file' && (
        <MoveDialog
          file={asking.file}
          sections={sections}
          busy={busy}
          error={error}
          onClose={() => setAsking(null)}
          onAddSection={() => {
            setAsking(null);
            setNaming({ kind: 'new-section' });
          }}
          onMove={(to) => void act(() => api.patch(`/teacher/library/files/${asking.file.id}`, { section_id: to.id }), `${asking.file.name} is now in ${to.name}.`)}
        />
      )}
    </div>
  );
}

/** One section: its files, the ones going up, and a way to add more (a button, or files dropped on it). */
function SectionCard({ section, jobs, onAdd, menu, children }: { section: Section; jobs: UploadJob[]; onAdd: (files: FileList) => void; menu: ReactNode; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) onAdd(e.dataTransfer.files);
  };
  return (
    <Card
      aria-label={section.name}
      className={cn(over && 'outline-2 outline-dashed outline-offset-2 outline-primary')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <CardHead title={section.name}>
        <span className="flex items-center gap-1.5">
          <Count n={section.files.length} />
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPTED}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              if (e.target.files?.length) onAdd(e.target.files);
              e.target.value = '';
            }}
          />
          <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
            <Icon name="upload-line" className="size-4" />
            Add files
          </Button>
          <Menu>
            <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Options for ${section.name}`} />}>
              <Icon name="more-2-line" />
            </MenuTrigger>
            <MenuContent side="bottom" align="end">
              {menu}
            </MenuContent>
          </Menu>
        </span>
      </CardHead>
      {jobs.length > 0 && (
        <ul>
          {jobs.map((j) => (
            <UploadRow key={j.key} job={j} />
          ))}
        </ul>
      )}
      {section.files.length ? (
        <ul>{children}</ul>
      ) : (
        !jobs.length && <p className="border-t border-border px-4 py-5 text-sm text-muted-foreground">No files yet. Click Add files, or drop PDFs and photos here.</p>
      )}
    </Card>
  );
}

function UploadRow({ job }: { job: UploadJob }) {
  const fraction = job.file.size ? job.sent / job.file.size : 0;
  return (
    <li className="flex items-center gap-3 border-t border-border px-4 py-2.5">
      <Icon name={job.type === 'application/pdf' ? 'pdf-line' : 'pic-line'} className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-[550]">{job.file.name}</span>
        {job.state === 'failed' ? (
          <span className="block text-[0.875rem] text-destructive-text">{job.problem}</span>
        ) : job.state === 'done' ? (
          <span className="block text-[0.875rem] text-success-text">Added</span>
        ) : (
          <span className="mt-1 flex items-center gap-2">
            <Progress value={fraction} label={`${job.file.name} going up`} className="h-1.5 flex-1" />
            <span className="shrink-0 text-[0.75rem] tabular-nums text-muted-foreground">
              {job.state === 'waiting' ? 'Waiting' : `${sizeLabel(job.sent)} of ${sizeLabel(job.file.size)}`}
            </span>
          </span>
        )}
      </span>
      {job.state === 'failed' && (
        <Button variant="outline" size="sm" onClick={() => uploads.retry(job)}>
          Try again
        </Button>
      )}
      {job.state !== 'done' && (
        <Button variant="ghost" size="icon" aria-label={`Stop adding ${job.file.name}`} onClick={() => uploads.cancel(job)}>
          <Icon name="close-line" className="size-4" />
        </Button>
      )}
    </li>
  );
}

function NameDialog({ naming, className, busy, error, onClose, onSave }: { naming: Naming; className: string; busy: boolean; error: string | null; onClose: () => void; onSave: (name: string) => void }) {
  const [ext] = useState(naming.kind === 'rename-file' ? splitName(naming.file.name)[1] : '');
  const [name, setName] = useState(naming.kind === 'rename-section' ? naming.section.name : naming.kind === 'rename-file' ? splitName(naming.file.name)[0] : '');
  const title = naming.kind === 'new-section' ? 'New section' : naming.kind === 'rename-section' ? 'Rename section' : 'Rename file';
  const description =
    naming.kind === 'new-section' ? `Name it so students know what is inside. In ${className}.` : naming.kind === 'rename-section' ? 'Its files stay where they are.' : ext ? `It stays a ${ext} file.` : undefined;
  const max = naming.kind === 'rename-file' ? 120 - ext.length : 40;
  const label = naming.kind === 'rename-file' ? 'File name' : 'Section name';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={description}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onSave(name.trim());
          }}
          className="flex flex-col gap-4"
        >
          <Field id="lib-name" label={label}>
            <Input id="lib-name" autoFocus maxLength={max} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {naming.kind === 'new-section' && (
            <div className="flex flex-wrap gap-2">
              {SECTION_SUGGESTIONS.map((n) => (
                <Button key={n} variant="secondary" size="sm" onClick={() => setName(n)}>
                  {n}
                </Button>
              ))}
            </div>
          )}
          {error && (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2.5 text-sm text-destructive-text">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy} disabled={!name.trim()}>
              {naming.kind === 'new-section' ? 'Add section' : 'Save'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({
  file,
  sections,
  busy,
  error,
  onClose,
  onAddSection,
  onMove,
}: {
  file: LibFile;
  sections: Section[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAddSection: () => void;
  onMove: (to: Section) => void;
}) {
  const others = sections.filter((x) => x.id !== file.section_id);
  const from = sections.find((x) => x.id === file.section_id);
  const [to, setTo] = useState(others[0]?.id ?? '');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={others.length ? 'Move to another section' : 'Add another section first'} description={others.length ? file.name : undefined}>
        {!others.length ? (
          <>
            <p className="text-sm text-muted-foreground">A file moves from one section to another. This shelf has only {from?.name ?? 'one section'} so far.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={onAddSection}>
                <Icon name="add-line" className="size-4" />
                Add a section
              </Button>
            </div>
          </>
        ) : (
          <>
            <Field id="move-to" label="Section">
              <Select id="move-to" value={to} onChange={(e) => setTo(e.target.value)}>
                {others.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({count(x.files.length, 'file')})
                  </option>
                ))}
              </Select>
            </Field>
            {error && (
              <p role="alert" className="mt-3 rounded-md bg-destructive-soft px-3 py-2.5 text-sm text-destructive-text">
                {error}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button busy={busy} disabled={!to} onClick={() => onMove(others.find((x) => x.id === to)!)}>
                Move
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
