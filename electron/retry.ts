const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES']);
const pause = new Int32Array(new SharedArrayBuffer(4));

/**
 * Runs a file operation, retrying while another app (antivirus, OneDrive, the search indexer) briefly holds the file.
 * Other errors throw at once.
 * ponytail: blocks the main process up to 75 ms, only while a file is locked; go async (and hold quit for pending
 * saves) if that ever glitches the Discord audio.
 */
export function retryBusy<T>(fn: () => T): T {
  for (let i = 1; ; i++) {
    try {
      return fn();
    } catch (err) {
      if (i >= 4 || !BUSY.has((err as NodeJS.ErrnoException).code ?? '')) throw err;
      Atomics.wait(pause, 0, 0, 25);
    }
  }
}
