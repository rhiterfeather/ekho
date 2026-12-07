import { signal, untracked } from '@angular/core';
import { mediaUrl } from './media';

const known = signal<ReadonlyMap<string, number>>(new Map());
const queued = new Set<string>();
let queue = Promise.resolve();

/** Length in seconds of each track read so far, by library path. */
export const durations = known.asReadonly();

/**
 * Reads the lengths not known yet from the files' metadata, one at a time. A file that fails is retried on the next call.
 * ponytail: cached by path while the app runs, so a file replaced in place keeps its old length until restart.
 */
export function loadDurations(paths: readonly string[]): void {
  for (const path of paths) {
    if (queued.has(path) || untracked(known).has(path)) continue;
    queued.add(path);
    queue = queue.then(async () => {
      const seconds = await read(path);
      queued.delete(path);
      if (Number.isFinite(seconds)) known.update((m) => new Map(m).set(path, seconds));
    });
  }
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
