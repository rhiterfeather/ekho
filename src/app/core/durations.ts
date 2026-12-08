import { signal, untracked } from '@angular/core';
import { mediaUrl } from './media';

const known = signal<ReadonlyMap<string, number>>(new Map());
let queued = new Set<string>();
let queue = Promise.resolve();
let knownRoot: string | null = null;
/** Lengths read since the last flush: published together, not one signal change (and page update) per file. */
const pending = new Map<string, number>();
let flushing: ReturnType<typeof setTimeout> | undefined;

/** Length in seconds of each track read so far, by library path (of the library last passed to loadDurations). */
export const durations = known.asReadonly();

/**
 * Reads the lengths not known yet from the files' metadata, one at a time. A file that fails is retried on the next call.
 * Another library starts over: the same relative path is another file there.
 * ponytail: cached by path while the app runs, so a file replaced in place keeps its old length until restart.
 */
export function loadDurations(root: string | null, paths: readonly string[]): void {
  if (root !== knownRoot) {
    knownRoot = root;
    known.set(new Map());
    pending.clear();
    queued = new Set(); // reads still queued for the old library find their set replaced and drop their result
  }
  const mine = queued;
  for (const path of paths) {
    if (mine.has(path) || pending.has(path) || untracked(known).has(path)) continue;
    mine.add(path);
    queue = queue.then(async () => {
      if (mine !== queued) return;
      const seconds = await read(path);
      if (mine !== queued) return;
      mine.delete(path);
      if (!Number.isFinite(seconds)) return;
      pending.set(path, seconds);
      flushing ??= setTimeout(flush, 250);
    });
  }
}

function flush(): void {
  flushing = undefined;
  known.update((m) => new Map([...m, ...pending]));
  pending.clear();
}

function read(path: string): Promise<number> {
  return new Promise((resolve) => {
    const a = new Audio();
    const done = (seconds: number) => {
      a.onloadedmetadata = a.onerror = null;
      a.removeAttribute('src');
      a.load(); // releases the media player
      resolve(seconds);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(NaN);
    a.src = mediaUrl(path);
  });
}
