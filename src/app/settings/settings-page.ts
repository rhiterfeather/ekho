import { Component, computed, inject, signal } from '@angular/core';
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
        <!-- Last, but first while an update waits (the dot on the Settings gear points here). -->
        <section class="card" [style.order]="updates.ready() ? -1 : 0">
          <h2>Updates</h2>
          @if (updates.ready(); as version) {
            <div class="row ready">
              <p class="note">
                @if (autoUpdate()) {
                  Ekho {{ version }} will install when you quit, or you can restart to install it now. Restarting stops all audio: Discord
                  reconnects by itself, but you need to start playback again.
                } @else {
                  Restart to install Ekho {{ version }}. Restarting stops all audio: Discord reconnects by itself, but you need to start
                  playback again.
                }
              </p>
              <button class="btn primary" type="button" [disabled]="restarting()" (click)="restart()">Restart now</button>
            </div>
          }
          <label class="row toggle">
            <input
              type="checkbox"
              class="switch"
              [checked]="autoUpdate()"
              #autoBox
              (change)="settings.set({ autoUpdate: autoBox.checked })"
            />
            <span>Install updates automatically</span>
          </label>
          <p class="hint">
            Ekho checks for updates when it starts and installs them when you quit. When off, Ekho doesn't check, but you can download new
            versions from the
            <a href="https://github.com/rhiterfeather/ekho/releases" target="_blank" rel="noopener">Releases page</a>.
          </p>
        </section>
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
      color: var(--danger);
    }
    .note {
      flex: 1;
      color: var(--text-dim);
    }
    .ready {
      margin-bottom: 14px;
    }
    .toggle {
      cursor: pointer;
    }
    .hint {
      margin-top: 8px;
      color: var(--text-faint);
      font-size: 12.5px;
      a {
        color: var(--accent);
        &:hover {
          text-decoration: underline;
        }
      }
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
  protected readonly autoUpdate = computed(() => this.settings.settings()?.autoUpdate ?? true);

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
