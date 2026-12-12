import { shell, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isAudioPath, type LibraryFile, type LibraryScan, type PathMove } from '../shared/data.ts';
import type { Invokes } from '../shared/ipc.ts';
import * as ipc from './ipc.ts';
import { notify } from './notify.ts';

const DEBOUNCE_MS = 300;

let win: BrowserWindow | null = null;
let root: string | null = null;
let watcher: fs.FSWatcher | null = null;
let timer: NodeJS.Timeout | undefined;
// The toast shown since the last good scan: one per problem, but an error still follows a warning.
let warned: 'warn' | 'error' | null = null;
let seq = 0;

const hidden = (name: string) => name.startsWith('.') || name.startsWith('$') || name === 'System Volume Information';
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Recursive walk of the library (or of its folder `under`): every folder (also empty ones) and the audio files with their file id. */
async function scanRoot(r: string, under = ''): Promise<LibraryScan> {
  const folders: string[] = [];
  const files: LibraryFile[] = [];
  async function walk(rel: string): Promise<void> {
    const entries = await fs.promises.readdir(rel ? path.join(r, rel) : r, { withFileTypes: true });
    const jobs: Promise<void>[] = [];
    for (const e of entries) {
      if (hidden(e.name)) continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      // A folder or file that vanishes mid-scan is skipped; the watcher fires again for the change.
      if (e.isDirectory()) {
        folders.push(p);
        jobs.push(walk(p).catch(() => undefined));
      } else if (e.isFile() && isAudioPath(p)) {
        jobs.push(
          fs.promises.stat(path.join(r, p), { bigint: true }).then(
            (s) => void files.push({ path: p, ino: s.ino.toString() }),
            () => undefined,
          ),
        );
      }
    }
    await Promise.all(jobs);
  }
  await walk(under);
  folders.sort(byName);
  files.sort((a, b) => byName(a.path, b.path));
  return { root: r, folders, files };
}

/** Rescans and tells the window. Only the newest of overlapping refreshes is sent. */
async function refresh(): Promise<void> {
  if (!root) return;
  const mine = ++seq;
  try {
    const scan = await scanRoot(root);
    warned = null;
    if (mine === seq && win && !win.isDestroyed()) ipc.emit(win.webContents, 'library:changed', scan);
  } catch (err) {
    warn(`The library folder can't be read: ${(err as Error).message}`);
  }
}

function warn(message: string, kind: 'warn' | 'error' = 'error'): void {
  if (warned === 'error' || warned === kind) return;
  warned = kind;
  notify(kind, message);
}

/** Start (or restart) scanning/watching the library at `root`; null stops. */
export function startLibrary(newRoot: string | null): void {
  watcher?.close();
  watcher = null;
  clearTimeout(timer);
  root = newRoot;
  warned = null;
  if (!newRoot) return;
  try {
    const w = fs.watch(newRoot, { recursive: true }, (_event, name) => {
      // Ekho's own data file (.ekho/) and other hidden paths never change the listing.
      if (name && name.split(/[\\/]/).some(hidden)) return;
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), DEBOUNCE_MS);
    });
    watcher = w;
    // Node closes a watcher that errors (e.g. the drive was unplugged): forget it so the next load restarts it.
    w.on('error', (err) => {
      if (watcher === w) watcher = null;
      warn(`Lost access to the library folder. Once it is available, choose it again in Settings. (${err.message})`);
    });
  } catch (err) {
    warn(`Ekho can't watch the library folder: ${(err as Error).message}`, 'warn');
  }
  void refresh();
}

/**
 * Starts the library at `r` unless it already runs there. Every library load goes through here: picking the same
 * folder again (it was missing at launch, or its watcher died) would otherwise leave no scan and no watcher.
 */
export function ensureLibrary(r: string): void {
  if (r !== root || !watcher) startLibrary(r);
}

/** Absolute path of a library-relative path, refusing anything outside the library or inside `.ekho/`. */
function abs(rel: string, allowRoot = false): string {
  if (!root) throw new Error('No library folder is set');
  if (typeof rel !== 'string') throw new Error('Invalid path');
  if (rel === '') {
    if (allowRoot) return root;
    throw new Error('Invalid path');
  }
  const parts = rel.split('/');
  if (path.isAbsolute(rel) || /[:\\\0]/.test(rel) || parts.some((s) => s === '' || s === '.' || s === '..')) {
    throw new Error(`"${rel}" is not a path inside the library`);
  }
  if (parts[0].toLowerCase() === '.ekho') throw new Error("Ekho's data folder can't be changed from the library");
  return path.join(root, ...parts);
}

function checkName(name: string): string {
  if (!name || name === '.' || name === '..') throw new Error('Enter a name');
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) throw new Error(`A name can't contain any of < > : " / \\ | ? *`);
  if (/[. ]$/.test(name)) throw new Error("A name can't end with a dot or a space");
  if (/^[.$]/.test(name)) throw new Error(`A name can't start with "." or "$" (Ekho hides those)`);
  return name;
}

const exists = (p: string) => fs.existsSync(p);
const dirOf = (rel: string) => rel.slice(0, Math.max(rel.lastIndexOf('/'), 0));
const baseOf = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1);
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
/** Items that are not inside another listed item. */
function topLevel(rels: unknown): string[] {
  // A bare string would otherwise be spread into single characters (and those trashed or moved).
  if (!Array.isArray(rels) || !rels.every((r) => typeof r === 'string')) throw new Error('Invalid paths');
  return [...new Set(rels)].filter((p) => !rels.some((q) => q !== p && p.startsWith(q + '/')));
}

/** The audio files at or under `rel` (a file or a folder): only that part of the library is read. */
async function audioUnder(rel: string): Promise<string[]> {
  // Gone already: the move itself fails with a clear message. lstat: like the scan, links aren't followed.
  if (!(await fs.promises.lstat(abs(rel)).catch(() => null))?.isDirectory()) return isAudioPath(rel) ? [rel] : [];
  return (await scanRoot(root!, rel)).files.map((f) => f.path);
}

/** Audio files that changed path when `from` (a file or folder) became `to`; `files` were listed before the move. */
function movedFiles(files: string[], from: string, to: string): PathMove[] {
  const out: PathMove[] = [];
  for (const f of files) {
    if (f === from) out.push({ from, to });
    else if (f.startsWith(from + '/')) out.push({ from: f, to: to + f.slice(from.length) });
  }
  return out;
}

async function rename(from: string, to: string): Promise<void> {
  try {
    await fs.promises.rename(abs(from), abs(to));
  } catch (err) {
    throw new Error(`Could not move "${baseOf(from)}": ${(err as Error).message}`);
  }
}

/** A library handler; one that `changes` the folder rescans it once it has answered. */
function handle<C extends keyof Invokes>(
  channel: C,
  fn: (...args: Parameters<Invokes[C]>) => Promise<ReturnType<Invokes[C]>>,
  changes = true,
): void {
  ipc.handle(channel, async (_e, ...args) => {
    try {
      return await fn(...args);
    } finally {
      // After the handler returned, so the renderer applies the result before it sees the new scan.
      if (changes) setTimeout(() => void refresh(), 0);
    }
  });
}

export function registerLibrary(window: BrowserWindow): void {
  win = window;

  handle('library:scan', async () => (root ? scanRoot(root) : null), false);

  handle('library:mkdir', async (relDir: string) => {
    abs(relDir);
    checkName(baseOf(relDir));
    if (!exists(abs(dirOf(relDir), true))) throw new Error('The parent folder no longer exists');
    if (exists(abs(relDir))) throw new Error(`"${baseOf(relDir)}" already exists`);
    await fs.promises.mkdir(abs(relDir));
    return relDir;
  });

  handle('library:move', async (rels: string[], dest: string): Promise<PathMove[]> => {
    if (!root) throw new Error('No library folder is set');
    if (!(await fs.promises.stat(abs(dest, true)).catch(() => null))?.isDirectory()) throw new Error('The target folder no longer exists');
    const plan: PathMove[] = [];
    const taken = new Set<string>();
    for (const from of topLevel(rels)) {
      abs(from);
      const name = baseOf(from);
      // Windows paths are case-insensitive: "Music" into "music/Sub" is into itself too.
      const f = from.toLowerCase();
      const d = dest.toLowerCase();
      if (d === f || d.startsWith(f + '/')) throw new Error(`Can't move "${name}" into itself`);
      const to = join(dest, name);
      if (to === from) continue;
      if (exists(abs(to)) || taken.has(to.toLowerCase()))
        throw new Error(`"${name}" already exists in ${dest ? `"${dest}"` : 'the library root'}`);
      taken.add(to.toLowerCase());
      plan.push({ from, to });
    }
    const before = await Promise.all(plan.map((m) => audioUnder(m.from)));
    const moves: PathMove[] = [];
    for (const [i, m] of plan.entries()) {
      await rename(m.from, m.to);
      moves.push(...movedFiles(before[i], m.from, m.to));
    }
    return moves;
  });

  handle('library:rename', async (rel: string, newName: string): Promise<{ path: string; moves: PathMove[] }> => {
    if (!root) throw new Error('No library folder is set');
    const source = abs(rel);
    const stat = await fs.promises.stat(source).catch(() => null);
    if (!stat) throw new Error(`"${baseOf(rel)}" no longer exists`);
    const name = checkName(newName.trim());
    const to = join(dirOf(rel), stat.isDirectory() ? name : name + path.posix.extname(rel));
    if (to === rel) return { path: rel, moves: [] };
    // Windows paths are case-insensitive: a case-only rename "exists" but is allowed.
    if (to.toLowerCase() !== rel.toLowerCase() && exists(abs(to))) throw new Error(`"${baseOf(to)}" already exists`);
    const files = await audioUnder(rel);
    await rename(rel, to);
    return { path: to, moves: movedFiles(files, rel, to) };
  });

  handle('library:trash', async (rels: string[]) => {
    for (const p of topLevel(rels)) {
      try {
        await shell.trashItem(abs(p));
      } catch (err) {
        throw new Error(`Could not move "${baseOf(p)}" to the Recycle Bin: ${(err as Error).message}`);
      }
    }
  });

  handle(
    'library:open',
    async (rel: string) => {
      // Folders and audio only: openPath would also launch an .exe/.bat/.lnk sitting in the library.
      const target = abs(rel, true);
      const isDir = (await fs.promises.stat(target).catch(() => null))?.isDirectory();
      if (!isDir && !isAudioPath(rel)) throw new Error('Only folders and audio files can be opened');
      const err = await shell.openPath(target);
      if (err) throw new Error(err);
    },
    false,
  );

  handle(
    'library:reveal',
    async (rel: string) => {
      shell.showItemInFolder(abs(rel, true));
    },
    false,
  );
}
