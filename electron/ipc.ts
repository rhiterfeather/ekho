// Main side of the renderer IPC contract (shared/ipc.ts). The arguments are typed as the contract says, but they come
// from the renderer: handlers still validate them before touching files, settings or tabs.
import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { Events, Invokes, Sends } from '../shared/ipc.ts';

type Result<C extends keyof Invokes> = ReturnType<Invokes[C]>;

/** Answers `echo.invoke(channel, ...)`; a throw rejects the renderer's promise with its message. */
export function handle<C extends keyof Invokes>(
  channel: C,
  fn: (e: IpcMainInvokeEvent, ...args: Parameters<Invokes[C]>) => Result<C> | Promise<Result<C>>,
): void {
  ipcMain.handle(channel, fn as (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown);
}

/** Receives `echo.send(channel, ...)`. */
export function listen<C extends keyof Sends>(channel: C, fn: (e: IpcMainEvent, ...args: Parameters<Sends[C]>) => void): void {
  ipcMain.on(channel, fn as (e: IpcMainEvent, ...args: unknown[]) => void);
}

/** Sends an event the renderer gets with `echo.on(channel, ...)`; a closed window is skipped. */
export function emit<C extends keyof Events>(wc: WebContents, channel: C, payload: Events[C]): void {
  if (!wc.isDestroyed()) wc.send(channel, payload);
}
