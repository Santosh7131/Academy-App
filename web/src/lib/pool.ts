// A few jobs at a time: the web app's copy of app/lib/core/pool.dart.

/**
 * Runs [job] for every item, [width] at a time, starting them in order. The first job that throws stops new ones from starting; the
 * jobs already running finish, then that error is thrown.
 */
export async function forEachLimited<T>(items: Iterable<T>, width: number, job: (item: T) => Promise<void>): Promise<void> {
  const it = items[Symbol.iterator]();
  let failed = false;
  let error: unknown;
  async function worker() {
    for (;;) {
      if (failed) return;
      const next = it.next();
      if (next.done) return;
      try {
        await job(next.value);
      } catch (e) {
        if (!failed) {
          failed = true;
          error = e;
        }
      }
    }
  }
  await Promise.all(Array.from({ length: width }, worker));
  if (failed) throw error;
}

/** Like [forEachLimited], but a job that throws does not stop the others: every item gets its turn, and the ones whose job threw come back with their error. */
export async function forEachSettled<T>(items: Iterable<T>, width: number, job: (item: T) => Promise<void>): Promise<Map<T, unknown>> {
  const it = items[Symbol.iterator]();
  const failed = new Map<T, unknown>();
  async function worker() {
    for (;;) {
      const next = it.next();
      if (next.done) return;
      try {
        await job(next.value);
      } catch (e) {
        failed.set(next.value, e);
      }
    }
  }
  await Promise.all(Array.from({ length: width }, worker));
  return failed;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
