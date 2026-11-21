import { Injectable, inject, signal } from '@angular/core';
import type { AppSettings } from '../../../shared/settings';
import { DataStore } from './data-store';
import { echo, ipcErrorMessage } from './echo';
import { NotifyService } from './notify';

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly data = inject(DataStore);
  private readonly notify = inject(NotifyService);
  readonly settings = signal<AppSettings | null>(null);

  async load(): Promise<void> {
    this.settings.set(await echo.invoke<AppSettings>('settings:get'));
  }

  /**
   * Merges `patch` into the settings (main validates and persists) and updates the signal.
   * Never rejects: a failure is shown as a toast and returns false, so callers may fire and forget.
   */
  async set(patch: Partial<AppSettings>): Promise<boolean> {
    try {
      this.settings.set(await echo.invoke<AppSettings>('settings:set', patch));
      return true;
    } catch (err) {
      this.notify.error(`Could not save the settings: ${ipcErrorMessage(err)}`);
      return false;
    }
  }

  /** Folder picker -> save as library -> load its data. True when a library is now loaded (false: cancelled or failed; see DataStore.loadError). */
  async chooseLibrary(): Promise<boolean> {
    const folder = await echo.invoke<string | null>('app:pick-folder');
    if (!folder || !(await this.set({ libraryPath: folder }))) return false;
    try {
      await this.data.load();
      return true;
    } catch {
      return false;
    }
  }
}
