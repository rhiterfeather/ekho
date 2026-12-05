import { Injectable, inject, signal } from '@angular/core';
import { DataStore } from './data-store';
import { ekho } from './ekho';

/** A downloaded update waiting to install (electron/updater.ts): shown on the Settings gear and in Settings. */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly data = inject(DataStore);
  /** Version of the downloaded update, else null. */
  readonly ready = signal<string | null>(null);

  constructor() {
    ekho.on('app:update-ready', (v) => this.ready.set(v));
    void ekho.invoke('app:update').then((v) => this.ready.set(v));
  }

  /** Saves the library, then quits, installs and starts Ekho again. */
  async restart(): Promise<void> {
    await this.data.flush(); // the library is saved before the installer closes Ekho
    await ekho.invoke('app:install-update');
  }
}
