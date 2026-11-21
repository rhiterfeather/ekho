import { Component, computed, inject } from '@angular/core';
import { SettingsStore } from '../core/settings-store';

@Component({
  selector: 'echo-browser-settings',
  template: `
    <section class="card">
      <h2>Browser</h2>
      <label class="row">
        <input type="checkbox" [checked]="adblock()" (change)="toggle($any($event.target).checked)" />
        <span>Block ads and trackers in browser tabs</span>
      </label>
      <p class="note">
        YouTube video ads are blocked on a best-effort basis: YouTube changes its ads often, so some may still get through.
      </p>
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
      gap: 10px;
      cursor: pointer;
    }
    input {
      width: 16px;
      height: 16px;
      accent-color: var(--neon-cyan);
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
  protected readonly adblock = computed(() => this.store.settings()?.adblock ?? true);

  protected toggle(on: boolean): void {
    void this.store.set({ adblock: on });
  }
}
