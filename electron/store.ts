import fs from 'node:fs';
import path from 'node:path';
import type { EkhoData } from '../shared/data.ts';
import { handle } from './ipc.ts';
import { ensureLibrary } from './library.ts';
import { notify } from './notify.ts';
import { getLibraryRoot } from './settings.ts';

const dataFile = (root: string) => path.join(root, '.ekho', 'library.json');
/** Tile images (Collection.art), served as ekho-media://art/<name> by media-protocol.ts. */
export const artDir = (root: string) => path.join(root, '.ekho', 'art');
export const ART_NAME = /^[0-9a-f-]{36}\.webp$/;
const MAX_ART_BYTES = 8 * 1024 * 1024; // the renderer sends ~640px webp thumbnails, far below this

/**
 * Deletes tile images no collection uses (replaced, removed, or their collection deleted). The renderer flushes before
 * loading, so `data` is the latest. Not run when library.json was unreadable: the broken file may still reference
 * images the user gets back by repairing it.
 */
function sweepArt(root: string, data: EkhoData): void {
  try {
    const used = new Set([...data.playlists, ...data.soundboards, ...data.crates].map((c) => c.art));
    for (const name of fs.readdirSync(artDir(root))) {
      if (ART_NAME.test(name) && !used.has(name)) fs.rmSync(path.join(artDir(root), name), { force: true });
    }
  } catch {
    // no art folder yet, or a file is locked: try again next load
  }
}

/** Writes a tile image the renderer already downscaled and encoded; returns its Collection.art name. */
function saveArt(root: unknown, bytes: unknown): string {
  if (typeof root !== 'string' || !loadedRoots.has(root)) throw new Error('refusing to write outside a loaded library');
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_ART_BYTES) throw new Error('invalid image');
  const name = `${crypto.randomUUID()}.webp`;
  fs.mkdirSync(artDir(root), { recursive: true });
  fs.writeFileSync(path.join(artDir(root), name), bytes);
  return name;
}

/**
 * Library roots handed to the renderer by 'store:load'; saves go only there. Not just the current root: after a
 * library switch the renderer still flushes the previous library's pending changes to its own folder.
 */
const loadedRoots = new Set<string>();

function readData(file: string): EkhoData {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); // editors may add a BOM
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
  // ponytail: no format version yet. Released libraries hold v0.1.0 files: the first change to this shape adds a version
  // field and migrates older files here.
  return raw as EkhoData;
}

function load(): { root: string; data: EkhoData | null } {
  const root = getLibraryRoot();
  if (!root) throw new Error('No library folder is selected.');
  if (!fs.existsSync(root)) throw new Error(`The library folder was not found: ${root}`);
  loadedRoots.add(root);
  ensureLibrary(root);
  const file = dataFile(root);
  if (!fs.existsSync(file)) return { root, data: null };
  try {
    const data = readData(file);
    sweepArt(root, data);
    return { root, data };
  } catch (err) {
    // Never delete user data: keep the broken file aside and fall back to the last backup.
    const aside = path.join(path.dirname(file), `library.corrupt-${Date.now()}.json`);
    try {
      fs.renameSync(file, aside);
    } catch {
      /* still try the backup */
    }
    try {
      const data = readData(file + '.bak');
      notify(
        'error',
        `Your library data could not be read, so the last backup was restored. The damaged file was saved as ${path.basename(aside)}. (${(err as Error).message})`,
      );
      return { root, data };
    } catch {
      notify(
        'error',
        `Your library data could not be read and there is no usable backup. The damaged file was saved as ${path.basename(aside)}. (${(err as Error).message})`,
      );
      return { root, data: null };
    }
  }
}

function save(root: unknown, data: unknown): boolean {
  try {
    if (typeof root !== 'string' || !data || typeof data !== 'object') throw new Error('invalid save request');
    if (!loadedRoots.has(root)) throw new Error(`refusing to write outside a loaded library: ${root}`);
    if (!fs.existsSync(root)) throw new Error(`library folder not found: ${root}`);
    const dir = path.join(root, '.ekho');
    const file = dataFile(root);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.renameSync(file + '.tmp', file);
    return true;
  } catch (err) {
    notify('error', `Could not save your library data. Ekho will try again after your next change. (${(err as Error).message})`);
    return false;
  }
}

export function registerStore(): void {
  handle('store:load', () => load());
  handle('store:save', (_e, root: unknown, data: unknown) => save(root, data));
  handle('store:art', (_e, root: unknown, bytes: unknown) => saveArt(root, bytes));
}
