import { moveItemInArray } from '@angular/cdk/drag-drop';
import { Injectable, inject, signal } from '@angular/core';
import {
  emptyData,
  movePaths,
  type Collection,
  type Crate,
  type CrateTrack,
  type EkhoData,
  type Playlist,
  type Soundboard,
  type TrackMeta,
} from '../../../shared/data';
import { ekho, ipcErrorMessage } from './ekho';
import { NotifyService } from './notify';

const SAVE_DELAY_MS = 400;

/** The EkhoData lists of playlists, soundboards and crates (also their route paths: /playlists/:id). */
export type CollectionList = 'playlists' | 'soundboards' | 'crates';

/** Single source of truth for the library data (playlists, soundboards, crates, categories, track metadata). */
@Injectable({ providedIn: 'root' })
export class DataStore {
  private readonly notify = inject(NotifyService);
  private readonly _data = signal<EkhoData>(emptyData());
  private readonly _loaded = signal(false);
  private readonly _root = signal<string | null>(null);

  readonly data = this._data.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  /** Absolute path of the library the data was loaded from. */
  readonly root = this._root.asReadonly();
  /** Why the last `load()` failed (e.g. the library folder is missing), else null. */
  readonly loadError = signal<string | null>(null);

  /** The data object last loaded or sent to main; anything else is unsaved. */
  private saved: EkhoData | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    window.addEventListener('beforeunload', () => this.flush());
  }

  /** Loads the data of the current library folder (flushing unsaved changes of the previous one first). */
  async load(): Promise<void> {
    // Main already showed why; once the new data replaces them, nothing would try to save these changes again.
    if (!(await this.flush())) this.notify.error('Your latest library changes could not be saved.');
    try {
      const res = await ekho.invoke('store:load');
      const data = res.data ?? emptyData();
      this.saved = data;
      this._root.set(res.root);
      this._data.set(data);
      this._loaded.set(true);
      this.loadError.set(null);
    } catch (err) {
      this.saved = null;
      this._root.set(null);
      this._data.set(emptyData());
      this._loaded.set(false);
      this.loadError.set(ipcErrorMessage(err));
      throw err;
    }
  }

  /** Immutable update; saved to disk ~400 ms later. */
  update(fn: (d: EkhoData) => EkhoData): void {
    if (!this._loaded()) return;
    const prev = this._data();
    const next = fn(prev);
    if (next === prev) return;
    this._data.set(next);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  /** Writes pending changes now; resolves once main has written them: false if the write failed. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const root = this._root();
    const data = this._data();
    if (!root || data === this.saved) return Promise.resolve(true);
    this.saved = data;
    // A failed write (e.g. OneDrive or antivirus holding library.json) leaves the data unsaved: the next change or
    // flush (closing the window, switching libraries) writes it again.
    return ekho.invoke('store:save', root, data).then(
      (ok) => {
        if (!ok && this.saved === data) this.saved = null;
        return ok;
      },
      () => {
        if (this.saved === data) this.saved = null;
        return false;
      },
    );
  }

  createPlaylist(name: string): string {
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, playlists: [...d.playlists, { id, name, entries: [], loop: false, shuffle: false }] }));
    return id;
  }

  createSoundboard(name: string): string {
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, soundboards: [...d.soundboards, { id, name, sounds: [] }] }));
    return id;
  }

  updatePlaylist(id: string, fn: (p: Playlist) => Playlist): void {
    this.update((d) => ({ ...d, playlists: d.playlists.map((p) => (p.id === id ? fn(p) : p)) }));
  }

  updateSoundboard(id: string, fn: (b: Soundboard) => Soundboard): void {
    this.update((d) => ({ ...d, soundboards: d.soundboards.map((b) => (b.id === id ? fn(b) : b)) }));
  }

  /** Appends the paths in the given order (duplicates allowed); returns how many were added: all of them. */
  addToPlaylist(id: string, paths: string[]): number {
    this.update((d) => ({
      ...d,
      tracks: withTracks(d.tracks, paths),
      playlists: d.playlists.map((p) =>
        p.id === id ? { ...p, entries: [...p.entries, ...paths.map((path) => ({ id: crypto.randomUUID(), path }))] } : p,
      ),
    }));
    return paths.length;
  }

  /** Removes every entry with one of these paths. */
  removeFromPlaylist(id: string, paths: ReadonlySet<string>): void {
    this.updatePlaylist(id, (p) => ({ ...p, entries: p.entries.filter((e) => !paths.has(e.path)) }));
  }

  /** Adds the paths that are not on the board yet; returns how many were added. */
  addToSoundboard(id: string, paths: string[]): number {
    let count = 0;
    this.update((d) => ({
      ...d,
      tracks: withTracks(d.tracks, paths),
      soundboards: d.soundboards.map((b) => {
        if (b.id !== id) return b;
        const have = new Set(b.sounds.map((s) => s.path));
        const added = paths.filter((p) => !have.has(p) && have.add(p));
        count = added.length;
        return { ...b, sounds: [...b.sounds, ...added.map((path) => ({ id: crypto.randomUUID(), path, volume: 1, loop: false }))] };
      }),
    }));
    return count;
  }

  /** Removes the board's sounds with these paths. */
  removeFromSoundboard(id: string, paths: ReadonlySet<string>): void {
    this.updateSoundboard(id, (b) => ({ ...b, sounds: b.sounds.filter((s) => !paths.has(s.path)) }));
  }

  createCrate(name: string): string {
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, crates: [...d.crates, { id, name, tracks: [], pins: [], columns: [], loopAll: false }] }));
    return id;
  }

  updateCrate(id: string, fn: (c: Crate) => Crate): void {
    this.update((d) => ({ ...d, crates: d.crates.map((c) => (c.id === id ? fn(c) : c)) }));
  }

  /** Adds the paths that are not in the crate yet; returns how many were added. */
  addToCrate(id: string, paths: string[]): number {
    let count = 0;
    this.update((d) => ({
      ...d,
      tracks: withTracks(d.tracks, paths),
      crates: d.crates.map((c) => {
        if (c.id !== id) return c;
        const have = new Set(c.tracks.map((t) => t.path));
        const added = paths.filter((p) => !have.has(p) && have.add(p));
        count = added.length;
        return {
          ...c,
          tracks: [...c.tracks, ...added.map((path) => ({ id: crypto.randomUUID(), path, loop: c.loopAll, favorite: false }))],
        };
      }),
    }));
    return count;
  }

  /** Changes one track's per-crate flags (loop, favorite). */
  patchCrateTrack(crateId: string, trackId: string, patch: Partial<CrateTrack>): void {
    this.updateCrate(crateId, (c) => ({ ...c, tracks: c.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)) }));
  }

  /** Pins a crate track (to the end of the pinned strip) or unpins it. */
  toggleCratePin(crateId: string, trackId: string): void {
    this.updateCrate(crateId, (c) => ({
      ...c,
      pins: c.pins.includes(trackId) ? c.pins.filter((p) => p !== trackId) : [...c.pins, trackId],
    }));
  }

  /** Removes the crate's tracks with these paths (and their pins). */
  removeFromCrate(id: string, paths: ReadonlySet<string>): void {
    this.updateCrate(id, (c) => {
      const gone = new Set(c.tracks.filter((t) => paths.has(t.path)).map((t) => t.id));
      return { ...c, tracks: c.tracks.filter((t) => !gone.has(t.id)), pins: c.pins.filter((p) => !gone.has(p)) };
    });
  }

  /** Re-points references after files moved: old path -> new path (see `movePaths`). */
  applyPathMoves(moves: Map<string, string>): void {
    if (moves.size) this.update((d) => movePaths(d, moves));
  }

  /** Sets or clears (`undefined`) a collection's tile image. The replaced file is swept from disk on the next load. */
  setArt(list: CollectionList, id: string, art: string | undefined): void {
    this.patchCollection(list, id, { art });
  }

  rename(list: CollectionList, id: string, name: string): void {
    this.patchCollection(list, id, { name });
  }

  /** The audio files stay in the library; only the playlist, soundboard or crate goes. */
  deleteCollection(list: CollectionList, id: string): void {
    this.update((d) => ({ ...d, [list]: (d[list] as Collection[]).filter((c) => c.id !== id) }));
  }

  private patchCollection(list: CollectionList, id: string, patch: Partial<Collection>): void {
    this.update((d) => ({ ...d, [list]: (d[list] as Collection[]).map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  }

  /** Moves a playlist, soundboard or crate to another one's place in its list. */
  reorder(list: CollectionList, id: string, toId: string): void {
    this.update((d) => {
      const items: { id: string }[] = [...d[list]];
      const from = items.findIndex((x) => x.id === id);
      const to = items.findIndex((x) => x.id === toId);
      if (from < 0 || to < 0 || from === to) return d;
      moveItemInArray(items, from, to);
      return { ...d, [list]: items };
    });
  }
}

function withTracks(tracks: Record<string, TrackMeta>, paths: string[]): Record<string, TrackMeta> {
  const missing = paths.filter((p) => !tracks[p]);
  if (!missing.length) return tracks;
  const next = { ...tracks };
  for (const p of missing) next[p] = { values: {} };
  return next;
}
