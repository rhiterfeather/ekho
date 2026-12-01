import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DataStore } from '../core/data-store';
import { SettingsStore } from '../core/settings-store';
import { BrowserSettings } from '../browser/browser-settings';
import { AudioSettings } from '../discord/audio-settings';
import { DiscordSettings } from '../discord/discord-settings';

@Component({
  selector: 'echo-settings-page',
  imports: [DiscordSettings, AudioSettings, BrowserSettings],
  template: `
    <div class="page">
      <div class="page-header">
        <button class="icon-btn" type="button" title="Back" (click)="back()"><span class="icon">arrow_back</span></button>
        <h1>Settings</h1>
      </div>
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
        <echo-audio-settings />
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
      margin-inline: auto;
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
  private readonly router = inject(Router);
  protected readonly settings = inject(SettingsStore);

  /** Back to the page Settings was opened from (the gear is reachable from anywhere). */
  protected back(): void {
    const from = this.router.lastSuccessfulNavigation()?.previousNavigation?.finalUrl;
    void this.router.navigateByUrl(from && !from.toString().startsWith('/settings') ? from : '/library');
  }
  protected readonly data = inject(DataStore);
}
