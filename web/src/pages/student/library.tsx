// The student's Library: every group and course they are in that has files, each with its sections, to open in a new tab or to
// download. Students only read here; the tutor fills the shelves (pages/tutor/library.tsx). The phone app's library rows and
// LibraryClassScreen (app/lib/features/student/library_screens.dart), on one page for a wide screen.
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Badge, Card, CardHead, Count, Notice } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { messageOf } from '@/lib/api';
import { parseTime, shortDate } from '@/lib/format';
import { openFile, sizeLabel, type LibFile } from '@/lib/library';
import { useSession } from '@/lib/session';
import { useStudentLibrary } from '@/lib/student';

export function StudentLibraryPage() {
  useTitle('Library');
  const s = useSession();
  const q = useStudentLibrary();
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const shelves = q.data ?? [];
  const words = search.trim().toLowerCase();
  const files = shelves.reduce((n, sh) => n + sh.sections.reduce((m, sec) => m + sec.files.length, 0), 0);

  const open = (f: LibFile, download = false) => {
    setError(null);
    void openFile(`/student/library/files/${f.id}/url`, download).catch((e) => setError(messageOf(e)));
  };

  const row = (f: LibFile, where?: string) => (
    <li key={f.id} className="flex items-center gap-3 border-t border-border px-4 py-2 hover:bg-accent">
      <Icon name={f.kind === 'pdf' ? 'pdf-line' : 'pic-line'} className="size-5 shrink-0 text-muted-foreground" />
      <button type="button" className="min-w-0 flex-1 cursor-pointer py-1 text-left" onClick={() => open(f)}>
        <span className="block truncate font-[550]">{f.name}</span>
        <span className="block truncate text-[0.875rem] text-muted-foreground">
          {[where, f.kind === 'pdf' ? 'PDF' : 'Photo', sizeLabel(f.size_bytes), `added ${shortDate(parseTime(f.created_at)!)}`].filter(Boolean).join(' · ')}
        </span>
      </button>
      <Button variant="ghost" size="sm" aria-label={`Download ${f.name}`} onClick={() => open(f, true)}>
        Download
      </Button>
    </li>
  );

  const found = words
    ? shelves.flatMap((sh) =>
        sh.sections.flatMap((sec) => sec.files.filter((f) => f.name.toLowerCase().includes(words)).map((f) => ({ f, where: `${sh.title} · ${sec.name}` }))),
      )
    : [];

  return (
    <Page className="max-w-4xl">
      <PageHead title="Library" lead={s.tuition?.name} />
      {error && <Notice>{error}</Notice>}
      {q.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        </Card>
      ) : !files ? (
        <Card>
          <EmptyState icon="book-line" title="No files yet">
            When your tutor adds notes, books or papers to your classes, they show up here.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="relative max-w-sm">
            <Icon name="search-line" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="Search files" placeholder="Search files" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          {words ? (
            <Card aria-label="Found">
              <CardHead title="Found">
                <Count n={found.length} />
              </CardHead>
              {found.length ? (
                <ul>{found.map(({ f, where }) => row(f, where))}</ul>
              ) : (
                <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground">No file has “{search.trim()}” in its name.</p>
              )}
            </Card>
          ) : (
            shelves.map((sh) => (
              <Card key={sh.key} aria-label={sh.title}>
                <CardHead title={sh.title}>
                  <Badge tone="outline">{sh.kind === 'course' ? 'Course' : 'Group'}</Badge>
                </CardHead>
                {sh.sections.map((sec) => (
                  <section key={sec.id} aria-label={`${sh.title}, ${sec.name}`}>
                    <h3 className="flex items-center justify-between gap-3 border-t border-border bg-muted/50 px-4 py-2 text-[0.875rem] font-semibold text-muted-foreground">
                      {sec.name}
                      <span className="font-medium tabular-nums">{sec.files.length}</span>
                    </h3>
                    <ul>{sec.files.map((f) => row(f))}</ul>
                  </section>
                ))}
              </Card>
            ))
          )}
        </>
      )}
    </Page>
  );
}
