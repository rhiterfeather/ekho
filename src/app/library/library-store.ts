import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { LibraryScan, PathMove } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { echo, ipcErrorMessage } from '../core/echo';
import { NotifyService } from '../core/notify';
import { reconcile } from './library-reconcile';
import { buildTree } from './library-tree';

/** Latest scan of the library folder, its folder tree, and the file operations. */
@Injectable({ providedIn: 'root' })
export class LibraryStore {
  private readonly data = inject(DataStore);
  private readonly notify = inject(NotifyService);

  readonly scan = signal<LibraryScan | null>(null);
  private readonly filePaths = computed(() => new Set(this.scan()?.files.map((f) => f.path)));
  private readonly tracks = computed(() => this.data.data().tracks);

  readonly tree = computed(() => buildTree(this.scan() ?? { root: '', folders: [], files: [] }));
  /** Folders that are open in the page; kept while the app runs. */
  readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** Paths being dragged out of the library tree (drop targets: its rows and the page's breadcrumbs); [] otherwise. */
  dragging: string[] = [];

  /** Track path -> names of the playlists / soundboards / crates that hold it; one pass per data change. */
  readonly membership = computed(() => {
    const out = new Map<string, { playlists: string[]; boards: string[]; crates: string[] }>();
    const seen = new Set<string>(); // path + container id: a playlist holding a track twice counts once
    const add = (path: string, key: 'playlists' | 'boards' | 'crates', id: string, name: string) => {
      if (seen.has(`${path}\n${id}`)) return;
      seen.add(`${path}\n${id}`);
      const m = out.get(path) ?? out.set(path, { playlists: [], boards: [], crates: [] }).get(path)!;
      m[key].push(name);
    };
    const d = this.data.data();
    for (const p of d.playlists) for (const e of p.entries) add(e.path, 'playlists', p.id, p.name);
    for (const b of d.soundboards) for (const s of b.sounds) add(s.path, 'boards', b.id, b.name);
    for (const c of d.crates) for (const t of c.tracks) add(t.path, 'crates', c.id, c.name);
    return out;
  });

  private started = false;
  private awaitingScan = false;
  private fetchSeq = 0;

  constructor() {
    // Library switched (or loaded): fetch its scan.
    effect(() => {
      this.data.root();
      untracked(() => void this.fetch());
    });
    // Keep tracked paths and file ids in line with the files on disk. Depends on `tracks` only, so
    // playlist/soundboard edits (volume drags etc.) don't re-run it; new tracks and moves still do.
    effect(() => {
      const scan = this.scan();
      const tracks = this.tracks();
      if (!scan || !this.data.loaded() || scan.root !== this.data.root() || this.awaitingScan) return;
      const { moves, inos } = reconcile(tracks, scan.files);
      if (moves.size) {
        this.data.applyPathMoves(moves);
        this.notify.info(`Re-linked ${moves.size} track${moves.size === 1 ? ' that was' : 's that were'} moved outside Echo`);
      } else if (inos.size) {
        // ponytail: a second pass records ids of re-linked tracks (the data change re-runs this effect).
        this.data.update((d) => {
          const tracks = { ...d.tracks };
          for (const [path, ino] of inos) if (tracks[path]) tracks[path] = { ...tracks[path], ino };
          return { ...d, tracks };
        });
      }
    });
  }

  /** True when a scan has arrived and the file is not in it (no scan yet = not missing). */
  isMissing(path: string): boolean {
    return this.scan() !== null && !this.filePaths().has(path);
  }

  /** Subscribes to changes made in Windows. Safe to call more than once. */
  start(): void {
    if (this.started) return;
    this.started = true;
    echo.on('library:changed', (scan) => {
      this.fetchSeq++;
      this.awaitingScan = false;
      this.scan.set(scan);
    });
  }

  private async fetch(): Promise<void> {
    const seq = ++this.fetchSeq;
    try {
      const scan = await echo.invoke('library:scan');
      if (seq === this.fetchSeq) {
        this.awaitingScan = false;
        this.scan.set(scan);
      }
    } catch (err) {
      this.notify.error(ipcErrorMessage(err));
    }
  }

  /** Audio files under the given files/folders, deduplicated, in tree order. */
  filesUnder(paths: Iterable<string>): string[] {
    const { nodes, order } = this.tree();
    const out = new Set<string>();
    for (const p of paths) {
      const n = nodes.get(p);
      if (n?.isFolder) n.leaves.forEach((l) => out.add(l));
      else if (n) out.add(p);
    }
    return [...out].sort((a, b) => order.get(a)! - order.get(b)!);
  }

  toggleExpanded(path: string, open = !this.expanded().has(path)): void {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (open) next.add(path);
      else next.delete(path);
      return next;
    });
  }

  /** Runs an IPC call; a failure becomes a toast and `undefined`. */
  private async run<T>(call: Promise<T>): Promise<T | undefined> {
    try {
      return await call;
    } catch (err) {
      this.notify.error(ipcErrorMessage(err));
      return undefined;
    }
  }

  private applyMoves(moves: PathMove[]): void {
    // The scan we hold predates the move: reconciling against it would undo the move.
    // ponytail: cleared by the next scan; a scan that was already in flight before the move can still slip through.
    if (moves.length) this.awaitingScan = true;
    this.data.applyPathMoves(new Map(moves.map((m) => [m.from, m.to])));
  }

  /** Keeps open folders open after they were moved or renamed. */
  private remapExpanded(from: string, to: string): void {
    const next = new Set<string>();
    for (const p of this.expanded()) next.add(p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p);
    this.expanded.set(next);
  }

  async mkdir(relDir: string): Promise<boolean> {
    return (await this.run(echo.invoke('library:mkdir', relDir))) !== undefined;
  }

  /** Moves into `dest` ('' = root); returns the new paths, or null on failure. */
  async move(paths: string[], dest: string): Promise<string[] | null> {
    const moves = await this.run(echo.invoke('library:move', paths, dest));
    if (!moves) return null;
    this.applyMoves(moves);
    const nodes = this.tree().nodes;
    // Same rule as main (library.ts topLevel): an item inside another moved folder moves with it.
    const top = paths.filter((p) => !paths.some((q) => q !== p && p.startsWith(q + '/')));
    return top.map((from) => {
      const to = dest ? `${dest}/${from.slice(from.lastIndexOf('/') + 1)}` : from.slice(from.lastIndexOf('/') + 1);
      if (nodes.get(from)?.isFolder) this.remapExpanded(from, to);
      return to;
    });
  }

  /** Returns the new path, or null on failure. */
  async rename(path: string, newName: string): Promise<string | null> {
    const res = await this.run(echo.invoke('library:rename', path, newName));
    if (!res) return null;
    this.applyMoves(res.moves);
    if (this.tree().nodes.get(path)?.isFolder) this.remapExpanded(path, res.path);
    return res.path;
  }

  /** Moves to the Recycle Bin; playlists/soundboards/crates keep their (now missing) references. */
  async trash(paths: string[]): Promise<boolean> {
    return (await this.run(echo.invoke('library:trash', paths).then(() => true))) === true;
  }

  async open(relPath: string): Promise<void> {
    await this.run(echo.invoke('library:open', relPath));
  }

  async reveal(relPath: string): Promise<void> {
    await this.run(echo.invoke('library:reveal', relPath));
  }
}
