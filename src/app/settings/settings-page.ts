import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DataStore } from '../core/data-store';
import { ipcErrorMessage } from '../core/ekho';
import { leaveSettings } from '../core/leave-settings';
import { NotifyService } from '../core/notify';
import { UpdateService } from '../core/updates';
import { SettingsStore } from '../core/settings-store';
import { BrowserSettings } from '../browser/browser-settings';
import { AudioSettings } from '../discord/audio-settings';
import { DiscordSettings } from '../discord/discord-settings';

@Component({
  selector: 'ekho-settings-page',
  imports: [DiscordSettings, AudioSettings, BrowserSettings],
  template: `
    <div class="page">
      <div class="page-header">
        <button class="icon-btn" type="button" title="Back" (click)="back()">
          <span aria-hidden="true" class="icon">arrow_back</span>
        </button>
        <h1>Settings</h1>
      </div>
      <div class="sections">
        @if (updates.ready(); as version) {
          <section class="card">
            <h2>Update ready</h2>
            <div class="row">
              <p class="note">
                Ekho {{ version }} is downloaded and installs the next time you quit Ekho. Restarting now installs it right away, but stops
                all audio and disconnects from Discord for a moment.
              </p>
              <button class="btn primary" type="button" [disabled]="restarting()" (click)="restart()">Restart now</button>
            </div>
          </section>
        }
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
        <ekho-discord-settings />
        <ekho-audio-settings />
        <ekho-browser-settings />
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
      color: var(--red);
    }
    .note {
      flex: 1;
      color: var(--text-dim);
    }
  `,
})
export class SettingsPage {
  private readonly router = inject(Router);
  protected readonly settings = inject(SettingsStore);
  protected readonly data = inject(DataStore);
  private readonly notify = inject(NotifyService);
  protected readonly updates = inject(UpdateService);
  protected readonly restarting = signal(false);

  protected back(): void {
    leaveSettings(this.router);
  }

  protected async restart(): Promise<void> {
    this.restarting.set(true);
    try {
      await this.updates.restart();
    } catch (err) {
      this.restarting.set(false);
      this.notify.error(`Could not install the update: ${ipcErrorMessage(err)}`);
    }
  }
}
