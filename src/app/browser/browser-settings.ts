import { Component, computed, inject, signal } from '@angular/core';
import { DialogService } from '../core/dialogs';
import { echo, ipcErrorMessage } from '../core/echo';
import { NotifyService } from '../core/notify';
import { SettingsStore } from '../core/settings-store';

@Component({
  selector: 'echo-browser-settings',
  template: `
    <section class="card">
      <h2>Browser</h2>
      <label class="row">
        <input type="checkbox" class="switch" [checked]="adblock()" #adblockBox (change)="toggle(adblockBox.checked)" />
        <span>Privacy protection: block trackers and ads in browser tabs</span>
      </label>
      <p class="note">Limits cross-site tracking and third-party requests. Blocking is best-effort, so some may still get through.</p>
      <div class="clear">
        <button class="btn" type="button" [disabled]="clearing()" (click)="clear()">
          <span aria-hidden="true" class="icon">cookie_off</span>Clear browsing data
        </button>
        <span class="note"
          >Removes cookies, site data and the cache of the browser tabs (you'll be signed out of sites). Open tabs reload.</span
        >
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      font-size: 15px;
      margin-bottom: 10px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
    }
    .clear {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 14px;
      .btn {
        flex-shrink: 0;
        white-space: nowrap;
      }
      .note {
        margin-top: 0;
      }
    }
    .note {
      margin-top: 8px;
      color: var(--text-faint);
      font-size: 12.5px;
    }
  `,
})
export class BrowserSettings {
  private readonly store = inject(SettingsStore);
  private readonly dialogs = inject(DialogService);
  private readonly notify = inject(NotifyService);
  protected readonly adblock = computed(() => this.store.settings()?.adblock ?? true);

  protected toggle(on: boolean): void {
    void this.store.set({ adblock: on });
  }

  protected readonly clearing = signal(false);
  protected async clear(): Promise<void> {
    if (
      !(await this.dialogs.confirm({
        title: 'Clear browsing data',
        message: 'Remove cookies, site data and cache for the browser tabs? You will be signed out of websites.',
        okText: 'Clear',
      }))
    )
      return;
    this.clearing.set(true);
    try {
      await echo.invoke('tabs:clear-data');
      this.notify.info('Browsing data cleared');
    } catch (err) {
      this.notify.error(`Could not clear browsing data: ${ipcErrorMessage(err)}`);
    } finally {
      this.clearing.set(false);
    }
  }
}
