import type { BrowserWindow } from 'electron';
import type { NotifyPayload } from '../shared/settings.ts';
import { emit } from './ipc.ts';

let target: BrowserWindow | null = null;

export function setNotifyTarget(win: BrowserWindow): void {
  target = win;
}

/** Shows a toast in the main window. */
export function notify(kind: NotifyPayload['kind'], message: string): void {
  if (kind === 'error') console.error(`[notify:error] ${message}`);
  if (target && !target.isDestroyed()) emit(target.webContents, 'app:notify', { kind, message });
}
