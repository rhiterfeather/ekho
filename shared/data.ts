// Echo library data model. Persisted by the main process to <library>/.echo/library.json.
// Shared by electron/ and src/: types and pure helpers only (no electron, node or angular imports).
//
// Paths are relative to the library root and always '/'-separated, e.g. "Ambience/Rain.mp3".

export const DATA_VERSION = 1;

export interface EchoData {
  version: number;
  categories: Category[];
  /**
   * Per-track metadata keyed by path. Every path referenced by a playlist, soundboard or crate has an
   * entry (so its `ino` can be tracked); tagging a track creates one too.
   */
  tracks: Record<string, TrackMeta>;
  playlists: Playlist[];
  soundboards: Soundboard[];
  crates: Crate[];
}

/**
 * How a category's value is edited and stored:
 * - text:   free text, one value                                        -> string
 * - select: one value picked from `options`                              -> string
 * - multi:  any number of values picked from `options`                   -> string[]
 * - tags:   any number of values; pick from `options` or type a new one
 *           (typed values are appended to `options`)                     -> string[]
 */
export type CategoryType = 'text' | 'select' | 'multi' | 'tags';
export type CategoryValue = string | string[];

/** Categories are global: a track's values follow it into every crate it is in. */
export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  /** Allowed/known values in display order. Unused for 'text'. */
  options: string[];
  /** Chip color for this category's values (any CSS color). */
  color: string;
}

export interface TrackMeta {
  /** File id from the latest library scan; lets Echo re-link the track after it is moved or renamed outside Echo. */
  ino?: string;
  /** categoryId -> value. A missing key means "empty". */
  values: Record<string, CategoryValue>;
}

/** What playlists, soundboards and crates share (their tiles on the list pages). */
export interface Collection {
  id: string;
  name: string;
  /** Tile image: a file name in <library>/.echo/art (the part of the picked image the user framed, 640x400). Unset shows a gradient. */
  art?: string;
}

export interface Playlist extends Collection {
  /** Play order. The same path may appear more than once. */
  entries: PlaylistEntry[];
  loop: boolean;
  shuffle: boolean;
}

export interface PlaylistEntry {
  id: string;
  path: string;
}

export interface Soundboard extends Collection {
  /** Unordered (displayed sorted by name). A path appears at most once per board. */
  sounds: SoundboardSound[];
}

export interface SoundboardSound {
  id: string;
  path: string;
  /** 0..1, multiplied by the app-wide Sounds volume. */
  volume: number;
  loop: boolean;
}

/** A table of tracks to search, sort, filter and play one at a time (shares the music deck with playlists). */
export interface Crate extends Collection {
  /** A path appears at most once per crate. */
  tracks: CrateTrack[];
  /** CrateTrack ids, in pin order. */
  pins: string[];
  /**
   * Category ids shown as table columns (and offered in the filter panel), shown in the categories' own order.
   * Categories belong to tracks; this only picks what this crate displays. New crates show none.
   */
  columns: string[];
  /**
   * The crate's "loop all" switch: turning it on/off sets every track's loop, and tracks added later start with
   * this value. Changing one track's loop leaves it as is. Off for new crates.
   */
  loopAll: boolean;
}

export interface CrateTrack {
  id: string;
  path: string;
  /** Repeats until stopped; otherwise plays once. */
  loop: boolean;
  /** Per crate: the same file can be a favorite in one crate and not another. */
  favorite: boolean;
}

/** Result of scanning the library folder (main -> renderer). Sorted by path. */
export interface LibraryScan {
  /** Absolute path of the library root. */
  root: string;
  /** Every folder, including empty ones, e.g. ["Ambience", "Ambience/Rain"]. */
  folders: string[];
  /** Audio files only. */
  files: LibraryFile[];
}

export interface LibraryFile {
  path: string;
  /** File id (inode / NTFS file index) as a string. */
  ino: string;
}

/** A library file that changed path (an Echo move or rename). */
export interface PathMove {
  from: string;
  to: string;
}

/** What Echo treats as audio (the formats Chromium plays natively): lower-case extension, no dot -> MIME type. */
export const AUDIO_TYPES: Readonly<Record<string, string>> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  weba: 'audio/webm',
  webm: 'audio/webm',
};

export function isAudioPath(path: string): boolean {
  const dot = path.lastIndexOf('.');
  return dot > path.lastIndexOf('/') && Object.hasOwn(AUDIO_TYPES, path.slice(dot + 1).toLowerCase());
}

/** Display name of a track: file name without extension. */
export function trackName(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

export function emptyData(): EchoData {
  return { version: DATA_VERSION, categories: [], tracks: {}, playlists: [], soundboards: [], crates: [] };
}

/**
 * Re-points every reference after files moved (old path -> new path). Moved metadata wins over existing
 * metadata at the target. Soundboards and crates keep each path once (the first one wins); a crate drops
 * the pins of the tracks that went.
 */
export function movePaths(d: EchoData, moves: ReadonlyMap<string, string>): EchoData {
  if (!moves.size) return d;
  const to = (p: string) => moves.get(p) ?? p;
  const tracks: Record<string, TrackMeta> = {};
  for (const [path, meta] of Object.entries(d.tracks)) if (!moves.has(path)) tracks[path] = meta;
  for (const [path, meta] of Object.entries(d.tracks)) if (moves.has(path)) tracks[to(path)] = meta;
  const once = <T extends { path: string }>(list: T[]): T[] => {
    const seen = new Set<string>();
    return list.map((x) => ({ ...x, path: to(x.path) })).filter((x) => !seen.has(x.path) && seen.add(x.path));
  };
  return {
    ...d,
    tracks,
    playlists: d.playlists.map((p) => ({ ...p, entries: p.entries.map((e) => ({ ...e, path: to(e.path) })) })),
    soundboards: d.soundboards.map((b) => ({ ...b, sounds: once(b.sounds) })),
    crates: d.crates.map((c) => {
      const kept = once(c.tracks);
      const ids = new Set(kept.map((t) => t.id));
      return { ...c, tracks: kept, pins: c.pins.filter((id) => ids.has(id)) };
    }),
  };
}
