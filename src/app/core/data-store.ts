import { Injectable, signal } from '@angular/core';
import { emptyData, type EchoData, type Playlist, type Soundboard, type TrackMeta } from '../../../shared/data';
import { echo, ipcErrorMessage } from './echo';

const SAVE_DELAY_MS = 400;

/** Single source of truth for the library data (playlists, soundboards, categories, track metadata). */
@Injectable({ providedIn: 'root' })
export class DataStore {
  private readonly _data = signal<EchoData>(emptyData());
  private readonly _loaded = signal(false);
  private readonly _root = signal<string | null>(null);

  readonly data = this._data.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  /** Absolute path of the library the data was loaded from. */
  readonly root = this._root.asReadonly();
  /** Why the last `load()` failed (e.g. the library folder is missing), else null. */
  readonly loadError = signal<string | null>(null);

  /** The data object last loaded or sent to main; anything else is unsaved. */
  private saved: EchoData | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    window.addEventListener('beforeunload', () => this.flush());
  }

  /** Loads the data of the current library folder (flushing unsaved changes of the previous one first). */
  async load(): Promise<void> {
    this.flush();
    try {
      const res = await echo.invoke<{ root: string; data: EchoData | null }>('store:load');
      const data = withCurrentColors(res.data ?? emptyData());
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
  update(fn: (d: EchoData) => EchoData): void {
    if (!this._loaded()) return;
    const prev = this._data();
    const next = fn(prev);
    if (next === prev) return;
    this._data.set(next);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  /** Writes pending changes now. */
  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const root = this._root();
    const data = this._data();
    if (!root || data === this.saved) return;
    this.saved = data;
    echo.send('store:save', root, data);
  }

  createPlaylist(name: string): string {
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, playlists: [...d.playlists, { id, name, entries: [], volume: 1, loop: false, shuffle: false }] }));
    return id;
  }

  createSoundboard(name: string): string {
    const id = crypto.randomUUID();
    this.update((d) => ({ ...d, soundboards: [...d.soundboards, { id, name, volume: 1, sounds: [] }] }));
    return id;
  }

  updatePlaylist(id: string, fn: (p: Playlist) => Playlist): void {
    this.update((d) => ({ ...d, playlists: d.playlists.map((p) => (p.id === id ? fn(p) : p)) }));
  }

  /** The audio files stay in the library; only the playlist goes. */
  deletePlaylist(id: string): void {
    this.update((d) => ({ ...d, playlists: d.playlists.filter((p) => p.id !== id) }));
  }

  updateSoundboard(id: string, fn: (b: Soundboard) => Soundboard): void {
    this.update((d) => ({ ...d, soundboards: d.soundboards.map((b) => (b.id === id ? fn(b) : b)) }));
  }

  /** The audio files stay in the library; only the soundboard goes. */
  deleteSoundboard(id: string): void {
    this.update((d) => ({ ...d, soundboards: d.soundboards.filter((b) => b.id !== id) }));
  }

  /** Appends the paths in the given order (duplicates allowed). */
  addToPlaylist(id: string, paths: string[]): void {
    this.update((d) => ({
      ...d,
      tracks: withTracks(d.tracks, paths),
      playlists: d.playlists.map((p) =>
        p.id === id ? { ...p, entries: [...p.entries, ...paths.map((path) => ({ id: crypto.randomUUID(), path }))] } : p,
      ),
    }));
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

  /** Re-points references after files moved: old path -> new path. Moved metadata wins over existing metadata at the target. */
  applyPathMoves(moves: Map<string, string>): void {
    if (!moves.size) return;
    const to = (p: string) => moves.get(p) ?? p;
    this.update((d) => {
      const tracks: Record<string, TrackMeta> = {};
      for (const [path, meta] of Object.entries(d.tracks)) if (!moves.has(path)) tracks[path] = meta;
      for (const [path, meta] of Object.entries(d.tracks)) if (moves.has(path)) tracks[to(path)] = meta;
      return {
        ...d,
        tracks,
        playlists: d.playlists.map((p) => ({ ...p, entries: p.entries.map((e) => ({ ...e, path: to(e.path) })) })),
        soundboards: d.soundboards.map((b) => {
          const seen = new Set<string>(); // a board holds each path once
          const sounds = b.sounds.map((s) => ({ ...s, path: to(s.path) })).filter((s) => !seen.has(s.path) && seen.add(s.path));
          return { ...b, sounds };
        }),
      };
    });
  }
}

/** Palette colors that were replaced (old -> new); categories saved with an old one get the new one. */
const RENAMED_COLORS: Record<string, string> = { '#ff3dcb': '#ff3db4', '#e83dff': '#c04dff' };

function withCurrentColors(d: EchoData): EchoData {
  if (!d.categories.some((c) => RENAMED_COLORS[c.color.toLowerCase()])) return d;
  return { ...d, categories: d.categories.map((c) => ({ ...c, color: RENAMED_COLORS[c.color.toLowerCase()] ?? c.color })) };
}

function withTracks(tracks: Record<string, TrackMeta>, paths: string[]): Record<string, TrackMeta> {
  const missing = paths.filter((p) => !tracks[p]);
  if (!missing.length) return tracks;
  const next = { ...tracks };
  for (const p of missing) next[p] = { values: {} };
  return next;
}
