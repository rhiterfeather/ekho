import { Component, computed, inject, signal } from '@angular/core';
import { ekho, ipcErrorMessage } from '../core/ekho';
import { SettingsStore } from '../core/settings-store';
import { DiscordService } from './discord';

/** Settings page: the bot token and connection, how to set up a bot, its avatar, and the multiple outputs mode. */
@Component({
  selector: 'ekho-discord-settings',
  template: `
    <section class="card">
      <div class="head">
        <h2>Discord</h2>
        <span class="status">
          <span
            class="led"
            [class.on]="state().status === 'connected'"
            [class.joining]="state().status === 'connecting'"
            [class.error]="state().status === 'error'"
          ></span>
          {{ statusText() }}
        </span>
      </div>
      <p class="lead">
        Stream everything Ekho plays (playlists, soundboards, crates and browser tabs) to a voice channel through your own bot.
      </p>
      @if (state().status === 'error' && state().error) {
        <p class="error"><span aria-hidden="true" class="icon">error</span>{{ state().error }}</p>
      }

      <form class="token" (submit)="save($event)">
        <input
          #field
          class="input mono"
          type="password"
          autocomplete="off"
          spellcheck="false"
          aria-label="Bot token"
          [placeholder]="state().hasToken ? 'A token is saved. Paste a new one to replace it' : 'Paste your bot token'"
          [value]="token()"
          (input)="token.set(field.value)"
        />
        <button class="btn primary" type="submit" [disabled]="!token().trim() || saving()">Save</button>
      </form>
      @if (tokenError(); as message) {
        <p class="error"><span aria-hidden="true" class="icon">error</span>{{ message }}</p>
      }

      <div class="actions">
        @if (state().status === 'connected' || state().status === 'connecting') {
          <button class="btn" type="button" (click)="discord.disconnect()">
            <span aria-hidden="true" class="icon">link_off</span>Disconnect
          </button>
        } @else {
          <button class="btn" type="button" [disabled]="!state().hasToken" (click)="discord.connect()">
            <span aria-hidden="true" class="icon">link</span>Connect
          </button>
        }
        @if (state().hasToken) {
          <button class="btn danger" type="button" (click)="removeToken()">Remove token</button>
        }
      </div>

      <details class="howto" [open]="!state().hasToken">
        <summary>Set up a bot</summary>
        <ol>
          <li>
            Open the <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">Discord Developer Portal</a>,
            click <b>New Application</b> and give it a name. This name is what your bot will be called.
          </li>
          <li>
            Open the <b>OAuth2</b> page. Under <b>Scopes</b> select <b>bot</b>, then under <b>Bot Permissions</b> select <b>Connect</b> and
            <b>Speak</b>. Set the <b>Integration Type</b> to <b>Guild Install</b>, copy the generated URL, paste it into a new browser tab
            and pick a server you manage to invite the bot.
          </li>
          <li>
            Open the <b>Bot</b> page, click <b>Reset Token</b> and copy the token. Paste it above and click <b>Save</b>; Ekho then connects
            on its own. Keep the token private: anyone with it can control your bot. No privileged intents are needed.
          </li>
          <li>Choose a voice channel under <b>OUTPUT</b> in the sidebar. Ekho joins it and streams your audio.</li>
        </ol>
      </details>

      <div class="bot-icon">
        <img src="ekho-icon.png" alt="Ekho icon" width="48" height="48" />
        <p>
          Your bot needs an avatar. Use the Ekho icon or your own: upload it under <b>App Icon</b> on the Developer Portal's
          <b>General Information</b> page.
        </p>
        <button class="btn" type="button" (click)="downloadIcon()">
          <span aria-hidden="true" class="icon">download</span>Download icon
        </button>
      </div>
      @if (iconError(); as message) {
        <p class="error"><span aria-hidden="true" class="icon">error</span>{{ message }}</p>
      }

      <label class="toggle">
        <input type="checkbox" class="switch" [checked]="state().multipleOutputs" #multiBox (change)="setMultiple(multiBox.checked)" />
        <span>
          Multiple outputs
          <span class="note"
            >Play to several outputs at once, such as This Computer and a voice channel. When off, picking an output replaces the current
            one.</span
          >
        </span>
      </label>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 6px;
    }
    h2 {
      flex: 1;
      font-size: 15px;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--text-dim);
      font-size: 12.5px;
    }
    .lead {
      color: var(--text-dim);
      font-size: 13px;
    }
    .error {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin-top: 10px;
      color: var(--red);
      font-size: 13px;
      user-select: text;
      .icon {
        font-size: 17px;
      }
    }
    .token {
      display: flex;
      gap: 8px;
      margin-top: 14px;
      .input {
        flex: 1;
        min-width: 0;
      }
    }
    .actions {
      display: flex;
      gap: 8px;
      margin-top: 10px;
      .icon {
        font-size: 18px;
      }
    }
    .toggle {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      cursor: pointer;
    }
    .note {
      display: block;
      margin-top: 2px;
      color: var(--text-faint);
      font-size: 12.5px;
    }
    .switch {
      margin-top: 1px;
    }
    .bot-icon {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      img {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        flex: none;
      }
      p {
        flex: 1;
        margin: 0;
        color: var(--text-dim);
        font-size: 13px;
      }
      b {
        color: var(--text);
        font-weight: 600;
      }
      .icon {
        font-size: 18px;
      }
    }
    .howto {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      color: var(--text-dim);
      font-size: 13px;
      summary {
        color: var(--text);
        font-weight: 500;
        cursor: pointer;
      }
      ol {
        margin: 8px 0 0;
        padding-left: 20px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        user-select: text;
      }
      b {
        color: var(--text);
        font-weight: 600;
      }
      a {
        color: var(--yellow);
        &:hover {
          text-decoration: underline;
        }
      }
    }
  `,
})
export class DiscordSettings {
  protected readonly discord = inject(DiscordService);
  private readonly settings = inject(SettingsStore);
  protected readonly state = this.discord.state;
  /** The typed token; never filled from main. */
  protected readonly token = signal('');
  protected readonly tokenError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly iconError = signal<string | null>(null);
  protected readonly statusText = computed(() => {
    const s = this.state();
    if (s.status === 'connected') return s.botName ? `Connected as ${s.botName}` : 'Connected';
    if (s.status === 'connecting') return 'Connecting…';
    if (s.status === 'error') return 'Not connected';
    return s.hasToken ? 'Disconnected' : 'No bot token';
  });

  protected async save(e: Event): Promise<void> {
    e.preventDefault();
    this.saving.set(true);
    this.tokenError.set(null);
    try {
      await this.discord.setToken(this.token());
      this.token.set('');
    } catch (err) {
      this.tokenError.set(ipcErrorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async downloadIcon(): Promise<void> {
    this.iconError.set(null);
    try {
      await ekho.invoke('app:download-bot-icon');
    } catch (err) {
      this.iconError.set(ipcErrorMessage(err));
    }
  }

  protected removeToken(): void {
    this.tokenError.set(null);
    this.discord.setToken('').catch(() => undefined);
  }

  protected setMultiple(on: boolean): void {
    void this.settings.set({ multipleOutputs: on });
  }
}
