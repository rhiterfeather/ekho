import { Component, computed, inject, signal } from '@angular/core';
import { ipcErrorMessage } from '../core/echo';
import { SettingsStore } from '../core/settings-store';
import { DiscordService } from './discord';

/** Settings page: the bot token, connection, the multiple outputs mode, and how to set up a bot. */
@Component({
  selector: 'echo-discord-settings',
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
      <p class="lead">Stream everything Echo plays (playlists, soundboards and browser tabs) into a voice channel through your own bot.</p>
      @if (state().status === 'error' && state().error) {
        <p class="error"><span class="icon">error</span>{{ state().error }}</p>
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
        <p class="error"><span class="icon">error</span>{{ message }}</p>
      }

      <div class="actions">
        @if (state().status === 'connected' || state().status === 'connecting') {
          <button class="btn" type="button" (click)="discord.disconnect()"><span class="icon">link_off</span>Disconnect</button>
        } @else {
          <button class="btn" type="button" [disabled]="!state().hasToken" (click)="discord.connect()"><span class="icon">link</span>Connect</button>
        }
        @if (state().hasToken) {
          <button class="btn danger" type="button" (click)="removeToken()">Remove token</button>
        }
      </div>

      <label class="toggle">
        <input type="checkbox" class="switch" [checked]="state().multipleOutputs" (change)="setMultiple($any($event.target).checked)" />
        <span>
          Multiple outputs
          <span class="note">Play to This Computer and voice channels at the same time. When off, picking an output replaces the current one.</span>
        </span>
      </label>

      <details class="howto" [open]="!state().hasToken">
        <summary>Set up a bot</summary>
        <ol>
          <li>
            Open the <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">Discord Developer Portal</a>
            and create a New Application.
          </li>
          <li>On its <b>Bot</b> page, click <b>Reset Token</b>, copy the token, paste it above and click Save.</li>
          <li>
            Invite the bot: on <b>OAuth2</b>, <b>URL Generator</b>, tick the <b>bot</b> scope and the <b>Connect</b> and <b>Speak</b>
            permissions, open the generated link and pick your server.
            @if (state().inviteUrl; as invite) {
              Or use <a [href]="invite" target="_blank" rel="noopener">this invite link</a>.
            }
          </li>
          <li>Pick a voice channel under <b>OUTPUT</b> in the sidebar.</li>
        </ol>
      </details>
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
    .led.joining {
      background: var(--neon-amber);
      box-shadow: 0 0 8px var(--neon-amber);
      animation: pulse 0.9s ease-in-out infinite alternate;
    }
    .led.error {
      background: var(--neon-red);
      box-shadow: 0 0 8px var(--neon-red);
    }
    @keyframes pulse {
      to {
        opacity: 0.25;
        box-shadow: none;
      }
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
      color: var(--neon-red);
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
      appearance: none;
      position: relative;
      flex: none;
      width: 34px;
      height: 18px;
      margin: 1px 0 0;
      border: 1px solid var(--border);
      border-radius: 9px;
      background: var(--bg-3);
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
      &::before {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: var(--text-dim);
        transition: transform 0.15s, background 0.15s;
      }
      &:checked {
        border-color: var(--neon-cyan);
        background: color-mix(in srgb, var(--neon-cyan) 30%, var(--bg-3));
        box-shadow: var(--glow);
        &::before {
          transform: translateX(16px);
          background: var(--neon-cyan);
        }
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
        color: var(--neon-cyan);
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

  protected removeToken(): void {
    this.tokenError.set(null);
    this.discord.setToken('').catch(() => undefined);
  }

  protected setMultiple(on: boolean): void {
    void this.settings.set({ multipleOutputs: on });
  }
}
