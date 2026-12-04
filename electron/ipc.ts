// Main side of the renderer IPC contract (shared/ipc.ts). The arguments are typed as the contract says, but they come
// from the renderer: handlers still validate them before touching files, settings or tabs.
import { ipcMain, session, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { Events, Invokes, Sends } from '../shared/ipc.ts';

type Result<C extends keyof Invokes> = ReturnType<Invokes[C]>;

/**
 * Echo's own pages (the main window, the mixer) use the default session; browser tabs, which load any website, have
 * their own. A tab never gets the `echo` bridge, but a compromised one must still not reach files, settings or the token.
 */
const trusted = (e: IpcMainEvent | IpcMainInvokeEvent) => e.sender.session === session.defaultSession;

/** Answers `echo.invoke(channel, ...)`; a throw rejects the renderer's promise with its message. */
export function handle<C extends keyof Invokes>(
  channel: C,
  fn: (e: IpcMainInvokeEvent, ...args: Parameters<Invokes[C]>) => Result<C> | Promise<Result<C>>,
): void {
  ipcMain.handle(channel, (e, ...args) => {
    if (!trusted(e)) throw new Error(`${channel}: not allowed from this page`);
    return (fn as (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown)(e, ...args);
  });
}

/** Receives `echo.send(channel, ...)`. */
export function listen<C extends keyof Sends>(channel: C, fn: (e: IpcMainEvent, ...args: Parameters<Sends[C]>) => void): void {
  ipcMain.on(channel, (e, ...args) => {
    if (trusted(e)) (fn as (e: IpcMainEvent, ...args: unknown[]) => void)(e, ...args);
  });
}

/** Sends an event the renderer gets with `echo.on(channel, ...)`; a closed window is skipped. */
export function emit<C extends keyof Events>(wc: WebContents, channel: C, payload: Events[C]): void {
  if (!wc.isDestroyed()) wc.send(channel, payload);
}
