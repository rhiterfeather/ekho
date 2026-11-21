import { Component, inject } from '@angular/core';
import { DataStore } from '../core/data-store';
import { SettingsStore } from '../core/settings-store';
import { BrowserSettings } from '../browser/browser-settings';
import { DiscordSettings } from '../discord/discord-settings';

@Component({
  selector: 'echo-settings-page',
  imports: [DiscordSettings, BrowserSettings],
  template: `
    <div class="page">
      <div class="page-header"><h1>Settings</h1></div>
      <div class="sections">
        <section class="card">
          <h2>Library</h2>
          <div class="row">
            <span class="path mono">{{ settings.settings()?.libraryPath ?? 'No library folder selected' }}</span>
            <button class="btn" type="button" (click)="settings.chooseLibrary()">Change…</button>
          </div>
          @if (data.loadError(); as error) {
            <p class="error">{{ error }}</p>
          }
        </section>
        <echo-discord-settings />
        <echo-browser-settings />
      </div>
    </div>
  `,
  styles: `
    .sections {
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 760px;
    }
    h2 {
      margin-bottom: 10px;
      font-size: 15px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .path {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
      color: var(--text-dim);
      font-size: 12.5px;
      user-select: text;
    }
    .error {
      margin-top: 10px;
      color: var(--neon-red);
    }
  `,
})
export class SettingsPage {
  protected readonly settings = inject(SettingsStore);
  protected readonly data = inject(DataStore);
}
