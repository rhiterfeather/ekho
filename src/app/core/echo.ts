// Typed access to the generic preload bridge (electron/preload.ts).
interface EchoBridge {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  send(channel: string, ...args: unknown[]): void;
  on(channel: string, listener: (...args: unknown[]) => void): () => void;
  platform: string;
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
  platform: window.echo?.platform ?? 'unknown',
};

/** Message of an error thrown by an `invoke` (strips Electron's "Error invoking remote method" wrapper). */
export function ipcErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}
