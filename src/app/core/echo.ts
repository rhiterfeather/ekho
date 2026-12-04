// Typed access to the generic preload bridge (electron/preload.ts), checked against the IPC contract (shared/ipc.ts).
import { signal, type Signal } from '@angular/core';
import type { Events, Invokes, Sends } from '../../../shared/ipc';

interface EchoBridge {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  send(channel: string, ...args: unknown[]): void;
  on(channel: string, listener: (...args: unknown[]) => void): () => void;
}

declare global {
  interface Window {
    echo: EchoBridge;
  }
}

export const echo = {
  invoke: <C extends keyof Invokes>(channel: C, ...args: Parameters<Invokes[C]>) =>
    window.echo.invoke(channel, ...args) as Promise<ReturnType<Invokes[C]>>,
  send: <C extends keyof Sends>(channel: C, ...args: Parameters<Sends[C]>) => window.echo.send(channel, ...args),
  /** Subscribe to a main -> renderer event; returns the unsubscribe function. */
  on: <C extends keyof Events>(channel: C, listener: (payload: Events[C]) => void) =>
    window.echo.on(channel, listener as (...args: unknown[]) => void),
};

/** The invoke channels that take no arguments and answer with a `T`. */
type GetterOf<T> = {
  [C in keyof Invokes]: Parameters<Invokes[C]> extends [] ? (ReturnType<Invokes[C]> extends T ? C : never) : never;
}[keyof Invokes];

/**
 * State the main process owns and pushes on `event` (e.g. the Discord bot's state), starting from the answer to
 * `invoke(get)`. A push is always newer, so the initial answer is dropped once one has arrived.
 */
export function mainState<E extends keyof Events>(event: E, get: GetterOf<Events[E]>, initial: Events[E]): Signal<Events[E]> {
  const state = signal(initial);
  let pushed = false;
  echo.on(event, (v) => {
    pushed = true;
    state.set(v);
  });
  (window.echo.invoke(get) as Promise<Events[E]>).then(
    (v) => {
      if (!pushed) state.set(v);
    },
    () => undefined,
  );
  return state.asReadonly();
}

/** Message of an error thrown by an `invoke` (strips Electron's "Error invoking remote method" wrapper). */
export function ipcErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}
