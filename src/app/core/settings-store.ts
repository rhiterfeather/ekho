import { Injectable, inject, signal } from '@angular/core';
import type { AppSettings } from '../../../shared/settings';
import { DataStore } from './data-store';
import { echo } from './echo';

@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly data = inject(DataStore);
  readonly settings = signal<AppSettings | null>(null);

  async load(): Promise<void> {
    this.settings.set(await echo.invoke<AppSettings>('settings:get'));
  }

  /** Merges `patch` into the settings (main validates and persists) and updates the signal. */
  async set(patch: Partial<AppSettings>): Promise<void> {
    this.settings.set(await echo.invoke<AppSettings>('settings:set', patch));
  }

  /** Folder picker -> save as library -> load its data. True when a library is now loaded (false: cancelled or failed; see DataStore.loadError). */
  async chooseLibrary(): Promise<boolean> {
    const folder = await echo.invoke<string | null>('app:pick-folder');
    if (!folder) return false;
    await this.set({ libraryPath: folder });
    try {
      await this.data.load();
      return true;
    } catch {
      return false;
    }
  }
}
