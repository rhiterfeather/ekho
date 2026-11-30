import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { EchoData } from '../shared/data.ts';
import { notify } from './notify.ts';
import { getLibraryRoot } from './settings.ts';

const dataFile = (root: string) => path.join(root, '.echo', 'library.json');

/**
 * Library roots handed to the renderer by 'store:load'; saves go only there. Not just the current root: after a
 * library switch the renderer still flushes the previous library's pending changes to its own folder.
 */
const loadedRoots = new Set<string>();

function readData(file: string): EchoData {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); // editors may add a BOM
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
  // ponytail: Echo writes this file; until the first public release its shape changes freely (no migrations).
  return raw as EchoData;
}

function load(): { root: string; data: EchoData | null } {
  const root = getLibraryRoot();
  if (!root) throw new Error('No library folder is selected.');
  if (!fs.existsSync(root)) throw new Error(`The library folder was not found: ${root}`);
  loadedRoots.add(root);
  const file = dataFile(root);
  if (!fs.existsSync(file)) return { root, data: null };
  try {
    return { root, data: readData(file) };
  } catch (err) {
    // Never delete user data: keep the broken file aside and fall back to the last backup.
    const aside = path.join(path.dirname(file), `library.corrupt-${Date.now()}.json`);
    try { fs.renameSync(file, aside); } catch { /* still try the backup */ }
    try {
      const data = readData(file + '.bak');
      notify('error', `library.json was unreadable (${(err as Error).message}); restored the last backup. The broken file was kept as ${path.basename(aside)}.`);
      return { root, data };
    } catch {
      notify('error', `library.json was unreadable (${(err as Error).message}) and there is no usable backup. The broken file was kept as ${path.basename(aside)}.`);
      return { root, data: null };
    }
  }
}

function save(root: unknown, data: unknown): void {
  try {
    if (typeof root !== 'string' || !data || typeof data !== 'object') throw new Error('invalid save request');
    if (!loadedRoots.has(root)) throw new Error(`refusing to write outside a loaded library: ${root}`);
    if (!fs.existsSync(root)) throw new Error(`library folder not found: ${root}`);
    const dir = path.join(root, '.echo');
    const file = dataFile(root);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    fs.renameSync(file + '.tmp', file);
  } catch (err) {
    notify('error', `Could not save your library data: ${(err as Error).message}`);
  }
}

export function registerStore(): void {
  ipcMain.handle('store:load', () => load());
  ipcMain.on('store:save', (_e, root: unknown, data: unknown) => save(root, data));
}
