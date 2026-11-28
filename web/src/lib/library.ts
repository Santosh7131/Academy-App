// The Library (api/src/routes/library.ts): files a tutor puts on the shelf of a group or a course, for its people to read and
// download. A shelf has sections ("PDFs", "Books"), a section has files, a file is a PDF or a photo of up to 100 MB. The bytes go
// straight from the browser to storage on signed links, in one request or, for a big file, in parts, and the server looks at what
// arrived before the file shows to anyone. The queue below lives as long as the app's page is open, so a tutor can move to other
// pages while files go up. The phone app's LibraryUploads (app/lib/core/library.dart).
import { useSyncExternalStore } from 'react';
import { api, ApiError, isApiError, messageOf } from './api';
import { session } from './session';

export type LibFile = { id: string; section_id: string; name: string; kind: 'pdf' | 'photo'; content_type: string; size_bytes: number; created_at: string };
export type Section = { id: string; name: string; position: number; files: LibFile[] };
export type Shelf = { sections: Section[]; files: number; bytes: number; used_bytes: number; quota_bytes: number; max_file_bytes: number };

/** A group's or a course's shelf: its address on the server, and its key in the upload queue. */
export type ShelfRef = { kind: 'group'; cls: number; subjectId: string } | { kind: 'course'; id: string };
export const shelfPath = (s: ShelfRef) => (s.kind === 'group' ? `/teacher/groups/${s.cls}/${s.subjectId}/library` : `/teacher/courses/${s.id}/library`);
export const shelfKey = (s: ShelfRef) => (s.kind === 'group' ? `g:${s.cls}:${s.subjectId}` : `c:${s.id}`);

export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const ACCEPTED = 'application/pdf,image/jpeg,image/png,image/webp';
export const SECTION_SUGGESTIONS = ['PDFs', 'Books', 'Test papers'];

/** "2.4 MB", "640 KB". */
export function sizeLabel(bytes: number): string {
  const one = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (bytes >= 1024 * 1024 * 1024) return `${one(bytes / (1024 * 1024 * 1024))} GB`;
  if (bytes >= 1024 * 1024) return `${one(bytes / (1024 * 1024))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The type a file is sent as, from its own type or, when the browser gives none, its name; null for a file the Library does not take. */
export function typeOf(f: File): string | null {
  const t = f.type.toLowerCase();
  if (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(t)) return t;
  if (t === 'image/jpg') return 'image/jpeg';
  const ext = f.name.toLowerCase().split('.').pop();
  return ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as Record<string, string>)[ext ?? ''] ?? null;
}

/** A file's name without its ending, and the ending ("Notes", ".pdf"). */
export function splitName(name: string): [string, string] {
  const dot = name.lastIndexOf('.');
  return dot > 0 && name.length - dot <= 6 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

/**
 * Opens a file in a new tab (or saves it, with `download`), on a link good for an hour. The tab is opened at once, while the click
 * still counts, and sent to the file once the link arrives, so the browser does not take it for a pop-up.
 */
export async function openFile(path: string, download = false): Promise<void> {
  if (download) {
    const r = await api.get<{ url: string }>(`${path}?download=1`);
    const a = document.createElement('a');
    a.href = r.url;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    return;
  }
  const tab = window.open('', '_blank');
  try {
    const r = await api.get<{ url: string }>(path);
    if (tab) {
      tab.opener = null;
      tab.location.href = r.url;
    } else window.location.assign(r.url);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

// ---------------------------------------------------------------- the upload queue

export type UploadJob = {
  key: number;
  shelf: string;
  sectionId: string;
  file: File;
  type: string;
  state: 'waiting' | 'sending' | 'done' | 'failed';
  sent: number;
  problem: string | null;
  fileId: string | null;
  cancelled: boolean;
};

type Plan =
  | { mode: 'single'; url: string; headers: Record<string, string> }
  | { mode: 'multipart'; part_size: number; parts: { n: number; size: number; done: boolean; url?: string }[] };

let jobs: UploadJob[] = [];
let nextKey = 1;
let running = false;
let doneCount = 0;
const toTell: string[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  jobs = [...jobs];
  for (const l of listeners) l();
};

function put(url: string, body: Blob, headers: Record<string, string>, job: UploadJob, base: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      job.sent = base + e.loaded;
      emit();
    };
    const check = () => job.cancelled && xhr.abort();
    const timer = setInterval(check, 500);
    xhr.onloadend = () => clearInterval(timer);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'upload_failed', 'The file did not go up. Try again.')));
    xhr.onerror = () => reject(new ApiError(0, 'upload_failed', 'The file did not go up. Check your internet connection, then try again.'));
    xhr.onabort = () => reject(new ApiError(0, 'cancelled', 'Stopped.'));
    xhr.send(body);
  });
}

async function send(job: UploadJob, plan: Plan) {
  if (plan.mode === 'single') {
    await put(plan.url, job.file, plan.headers, job, 0);
    job.sent = job.file.size;
    return;
  }
  let sent = plan.parts.filter((p) => p.done).reduce((n, p) => n + p.size, 0);
  for (const p of plan.parts) {
    if (p.done) continue;
    const start = (p.n - 1) * plan.part_size;
    for (let attempt = 1; ; attempt++) {
      try {
        // A part goes as plain bytes: a slice has no type of its own, so no content type is sent with it.
        await put(p.url!, job.file.slice(start, start + p.size), {}, job, sent);
        p.done = true;
        sent += p.size;
        job.sent = sent;
        break;
      } catch (e) {
        job.sent = sent;
        // A link that was refused (403) has run out; a new set comes with the next try.
        if (job.cancelled || attempt >= 3 || (isApiError(e) && e.status === 403)) throw e;
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
  }
}

async function run(job: UploadJob) {
  job.state = 'sending';
  job.problem = null;
  emit();
  try {
    let plan: Plan;
    if (job.fileId) {
      plan = (await api.post<{ upload: Plan }>(`/teacher/library/files/${job.fileId}/upload`)).upload;
    } else {
      const r = await api.post<{ file: LibFile; upload: Plan }>(`/teacher/library/sections/${job.sectionId}/files`, {
        name: job.file.name.slice(0, 120),
        content_type: job.type,
        size: job.file.size,
      });
      job.fileId = r.file.id;
      plan = r.upload;
    }
    await send(job, plan);
    if (job.cancelled) throw new ApiError(0, 'cancelled', 'Stopped.');
    await api.post(`/teacher/library/files/${job.fileId}/complete`, {}, { timeoutMs: 120_000 });
    job.state = 'done';
    job.sent = job.file.size;
    doneCount++;
    toTell.push(job.fileId!);
  } catch (e) {
    if (job.cancelled) {
      // A file stopped half way is taken off the server, so it never shows.
      if (job.fileId) void api.del(`/teacher/library/files/${job.fileId}`).catch(() => {});
      jobs = jobs.filter((j) => j !== job);
    } else {
      job.state = 'failed';
      // An upload the server lost or refused starts again from the beginning next time.
      if (isApiError(e) && ['upload_lost', 'upload_failed', 'not_that_type'].includes(e.code) && e.status === 409) {
        job.fileId = null;
        job.sent = 0;
      }
      job.problem = messageOf(e);
    }
  }
  emit();
}

async function pump() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = jobs.find((j) => j.state === 'waiting');
      if (!next) break;
      await run(next);
    }
  } finally {
    running = false;
  }
  // Nothing more is waiting: the students are told about what went up, in one notification for each shelf.
  while (toTell.length) {
    const ids = toTell.splice(0, 50);
    await api.post('/teacher/library/announce', { file_ids: ids }).catch(() => {});
  }
}

export const uploads = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => jobs,
  doneCount: () => doneCount,
  add(shelf: string, sectionId: string, files: { file: File; type: string }[]) {
    for (const f of files) jobs.push({ key: nextKey++, shelf, sectionId, file: f.file, type: f.type, state: 'waiting', sent: 0, problem: null, fileId: null, cancelled: false });
    emit();
    void pump();
  },
  cancel(job: UploadJob) {
    job.cancelled = true;
    if (job.state !== 'sending') {
      if (job.fileId) void api.del(`/teacher/library/files/${job.fileId}`).catch(() => {});
      jobs = jobs.filter((j) => j !== job);
    }
    emit();
  },
  retry(job: UploadJob) {
    job.state = 'waiting';
    job.problem = null;
    emit();
    void pump();
  },
  /** Clears the files that finished from a shelf's list. */
  clearDone(shelf: string) {
    jobs = jobs.filter((j) => !(j.shelf === shelf && j.state === 'done'));
    emit();
  },
  busy: () => jobs.some((j) => j.state === 'waiting' || j.state === 'sending'),
};

// Leaving the page with files still going up would lose them: the browser asks first.
window.addEventListener('beforeunload', (e) => {
  if (uploads.busy()) e.preventDefault();
});

// Signing out drops the queue: it belongs to the tutor who started it.
session.subscribe(() => {
  if (!session.get().token && jobs.length) {
    for (const j of jobs) j.cancelled = true;
    jobs = [];
    emit();
  }
});

export function useUploads(shelf: string) {
  const all = useSyncExternalStore(uploads.subscribe, uploads.get);
  return all.filter((j) => j.shelf === shelf);
}
