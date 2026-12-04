import type { LibraryFile, TrackMeta } from '../../../shared/data';

export interface Reconciled {
  /** Tracked path (now missing) -> the scanned path that has the same file id. */
  moves: Map<string, string>;
  /** Tracked path (present) -> its current file id, where the stored one is missing or different. */
  inos: Map<string, string>;
}

const usable = (ino: string | undefined): ino is string => !!ino && ino !== '0';

/** Re-links tracks moved/renamed outside Ekho by file id, and finds file ids to (re)record. */
export function reconcile(tracks: Record<string, TrackMeta>, files: LibraryFile[]): Reconciled {
  const present = new Map(files.map((f) => [f.path, f.ino]));
  const byIno = new Map<string, string[]>();
  for (const f of files) if (usable(f.ino)) byIno.set(f.ino, [...(byIno.get(f.ino) ?? []), f.path]);

  const moves = new Map<string, string>();
  const inos = new Map<string, string>();
  const used = new Set<string>();
  for (const [path, meta] of Object.entries(tracks)) {
    const now = present.get(path);
    if (now === undefined) {
      const same = usable(meta.ino) ? byIno.get(meta.ino) : undefined;
      const target = same?.length === 1 ? same[0] : undefined;
      if (target && !(target in tracks) && !used.has(target)) {
        used.add(target);
        moves.set(path, target);
      }
    } else if (usable(now) && meta.ino !== now) {
      inos.set(path, now);
    }
  }
  return { moves, inos };
}
