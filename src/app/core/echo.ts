// Typed access to the generic preload bridge (electron/preload.ts).
import { signal, type Signal } from '@angular/core';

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
  invoke: <T = void>(channel: string, ...args: unknown[]) => window.echo.invoke(channel, ...args) as Promise<T>,
  send: (channel: string, ...args: unknown[]) => window.echo.send(channel, ...args),
  /** Subscribe to a main -> renderer event; returns the unsubscribe function. */
  on: <T = void>(channel: string, listener: (payload: T) => void) => window.echo.on(channel, listener as (...args: unknown[]) => void),
};

/**
 * State the main process owns and pushes on `event` (e.g. the Discord bot's state), starting from the answer to
 * `invoke(get)`. A push is always newer, so the initial answer is dropped once one has arrived.
 */
export function mainState<T>(event: string, get: string, initial: T): Signal<T> {
  const state = signal(initial);
  let pushed = false;
  echo.on<T>(event, (v) => {
    pushed = true;
    state.set(v);
  });
  echo.invoke<T>(get).then(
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
