import { app, dialog } from 'electron';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/settings.ts';
import { handle } from './ipc.ts';
import { startLibrary } from './library.ts';
import { notify } from './notify.ts';
import { retryBusy } from './retry.ts';

/** Emits 'changed' (next: AppSettings, prev: AppSettings). */
export const settingsEvents = new EventEmitter();

// Everything in settings.json: AppSettings plus main-only keys (e.g. discordToken) that never reach the renderer.
let stored: Record<string, unknown> = {};
let file = '';

/** A failed write keeps the change for this session and tells the user; the next change writes everything again. */
function persist(): void {
  const tmp = file + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(stored, null, 2));
    retryBusy(() => fs.renameSync(tmp, file));
  } catch (err) {
    notify('error', `Could not save your settings. They apply until Ekho closes. (${(err as Error).message})`);
  }
}

export function getSettings(): AppSettings {
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) if (stored[key] !== undefined) s[key] = stored[key];
  return s as unknown as AppSettings;
}

const isDevice = (d: Record<string, unknown>) => typeof d?.['id'] === 'string' && typeof d['label'] === 'string';
const isInput = (i: Record<string, unknown>) =>
  typeof i?.['deviceId'] === 'string' &&
  typeof i['label'] === 'string' &&
  typeof i['volume'] === 'number' &&
  i['volume'] >= 0 &&
  i['volume'] <= 1 &&
  typeof i['muted'] === 'boolean' &&
  typeof i['local'] === 'boolean' &&
  (i['name'] === undefined || typeof i['name'] === 'string');

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const prev = getSettings();
  const next: Record<string, unknown> = { ...prev };
  // Only known keys with values of the right type: the renderer is not trusted to be bug-free.
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
    const v = patch[key];
    if (v === undefined) continue;
    const d = DEFAULT_SETTINGS[key];
    const ok =
      key === 'libraryPath'
        ? v === null || typeof v === 'string'
        : key === 'inputs'
          ? Array.isArray(v) && (v as unknown as Record<string, unknown>[]).every(isInput)
          : key === 'localDevice'
            ? v === null || isDevice(v as unknown as Record<string, unknown>)
            : key === 'bookmarks'
              ? Array.isArray(v) &&
                (v as unknown as Record<string, unknown>[]).every(
                  (b) => typeof b?.['id'] === 'string' && typeof b['name'] === 'string' && typeof b['url'] === 'string',
                )
              : key === 'musicVolume' || key === 'soundsVolume'
                ? typeof v === 'number' && v >= 0 && v <= 1
                : Array.isArray(d)
                  ? Array.isArray(v) && v.every((x) => typeof x === 'string')
                  : typeof v === typeof d;
    if (ok) next[key] = v;
  }
  if (JSON.stringify(next) === JSON.stringify(prev)) return prev;
  Object.assign(stored, next);
  persist();
  settingsEvents.emit('changed', next, prev);
  return next as unknown as AppSettings;
}

export function getLibraryRoot(): string | null {
  const p = getSettings().libraryPath;
  return p ? path.resolve(p) : null;
}

/** Main-only values (never sent to the renderer), e.g. the Discord token. */
export function getStoredValue(key: string): unknown {
  return stored[key];
}

export function setStoredValue(key: string, value: unknown): void {
  if (value === undefined) delete stored[key];
  else stored[key] = value;
  persist();
}

/** The Ekho icon. public/ first: `npm start` never writes dist/, so a copy there may be missing or stale. */
export function botIconPath(): string {
  const source = path.join(app.getAppPath(), 'public', 'ekho-icon.png');
  return fs.existsSync(source) ? source : path.join(app.getAppPath(), 'dist', 'ekho', 'browser', 'ekho-icon.png');
}

export function registerSettings(): void {
  file = path.join(app.getPath('userData'), 'settings.json');
  try {
    stored = JSON.parse(retryBusy(() => fs.readFileSync(file, 'utf8')));
    // Valid JSON but not settings (`null`, a list): getSettings would throw and no window would ever open.
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) throw new SyntaxError('not an object');
  } catch (err) {
    // Locked or unreadable, not damaged: starting fresh would overwrite the library path and the bot token.
    if (!(err instanceof SyntaxError) && (err as NodeJS.ErrnoException).code !== 'ENOENT') {
      dialog.showErrorBox(
        'Ekho could not start',
        `Ekho could not read its settings. Start Ekho again in a moment. (${(err as Error).message})`,
      );
      process.exit(1); // synchronous, unlike app.exit: nothing after this runs on unread settings
    }
    if (err instanceof SyntaxError) {
      console.error('settings: damaged, starting fresh', err);
      try {
        fs.renameSync(file, file + `.corrupt-${Date.now()}`);
      } catch {
        /* keep going */
      }
    }
    stored = {};
  }
  if (process.env['EKHO_LIBRARY']) updateSettings({ libraryPath: process.env['EKHO_LIBRARY'] });

  handle('settings:get', () => getSettings());
  handle('settings:set', (_e, patch: Partial<AppSettings>) => {
    const prev = getLibraryRoot();
    const next = updateSettings(patch ?? {});
    const root = getLibraryRoot();
    if (root !== prev) startLibrary(root && fs.existsSync(root) ? root : null);
    return next;
  });
  handle('app:pick-folder', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  handle('app:download-bot-icon', async () => {
    const r = await dialog.showSaveDialog({ defaultPath: 'ekho-icon.png', filters: [{ name: 'PNG image', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return false;
    await fs.promises.copyFile(botIconPath(), r.filePath);
    return true;
  });
}
