import { moveItemInArray } from '@angular/cdk/drag-drop';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LOCAL_OUTPUT } from '../../../shared/discord';
import { BrowserTabs } from '../browser/browser-tabs';
import { Reorder, savedOrder } from '../core/reorder';
import { SettingsStore } from '../core/settings-store';
import { DiscordService } from './discord';

type Led = 'on' | 'joining' | 'error';

/** Sidebar OUTPUT list: This Computer plus the voice channels of the bot's servers. Click = select (main applies the rules). */
@Component({
  selector: 'echo-output-list',
  imports: [RouterLink, Reorder],
  template: `
    <button type="button" class="row" [class.selected]="selected().has(local)" (click)="discord.selectOutput(local)">
      <span class="led" [class.on]="selected().has(local)"></span>
      <span class="icon">desktop_windows</span>
      <span class="name">This Computer</span>
    </button>

    @for (g of guilds(); track g.id) {
      <div [echoReorder]="g.id" (moved)="move($event, g.id)">
        <div class="guild" [title]="g.name">
          @if (g.icon && !brokenIcons().has(g.id)) {
            <img class="avatar" [src]="g.icon" alt="" (error)="iconFailed(g.id)" />
          } @else {
            <span class="avatar initials">{{ initials(g.name) }}</span>
          }
          <span class="name">{{ g.name }}</span>
        </div>
        @for (c of g.voiceChannels; track c.id) {
          @let led = leds().get(c.id);
          <button
            type="button"
            class="row channel"
            [class.selected]="selected().has(c.id)"
            [title]="state().failed[c.id] ?? c.name"
            (click)="discord.selectOutput(c.id)"
          >
            <span class="led" [class.on]="led === 'on'" [class.joining]="led === 'joining'" [class.error]="led === 'error'"></span>
            <span class="icon">volume_up</span>
            <span class="name">{{ c.name }}</span>
          </button>
        } @empty {
          <div class="hint">No voice channels</div>
        }
      </div>
    }

    @if (state().status !== 'connected') {
      <a class="hint link" [class.error]="state().status === 'error'" routerLink="/settings" (click)="tabs.showHome()">{{ hint() }}</a>
    } @else if (!state().guilds.length) {
      <a class="hint link" routerLink="/settings" (click)="tabs.showHome()">Invite your bot to a server to see its voice channels</a>
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 0 8px 12px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      height: 30px;
      padding: 0 12px;
      border: 0;
      border-radius: 7px;
      background: transparent;
      color: var(--text-dim);
      font: inherit;
      text-align: left;
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
        color: var(--text);
      }
      &.selected {
        background: color-mix(in srgb, var(--neon-cyan) 9%, transparent);
        color: var(--text);
        .icon {
          color: var(--neon-cyan);
        }
      }
      .icon {
        font-size: 17px;
        color: var(--text-faint);
      }
    }
    .channel {
      height: 28px;
      padding-left: 20px;
    }
    .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .guild {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
      padding: 4px 12px;
      color: var(--text-faint);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      cursor: grab;
    }
    .avatar {
      flex: none;
      width: 18px;
      height: 18px;
      border-radius: 6px;
      object-fit: cover;
    }
    .initials {
      display: grid;
      place-items: center;
      background: var(--bg-3);
      color: var(--text-dim);
      font-size: 8.5px;
      font-weight: 700;
    }
    .hint {
      display: block;
      padding: 10px 12px 4px;
      color: var(--text-faint);
      font-size: 12px;
      opacity: 0.8;
    }
    .link {
      cursor: pointer;
      &:hover {
        color: var(--neon-cyan);
        opacity: 1;
      }
      &.error {
        color: color-mix(in srgb, var(--neon-red) 70%, var(--text-faint));
      }
    }
  `,
})
export class OutputList {
  protected readonly discord = inject(DiscordService);
  protected readonly tabs = inject(BrowserTabs);
  private readonly settings = inject(SettingsStore);
  protected readonly local = LOCAL_OUTPUT;
  protected readonly state = this.discord.state;
  protected readonly selected = computed(() => new Set(this.state().outputs));
  protected readonly guilds = computed(() => savedOrder(this.state().guilds, this.settings.settings()?.guildOrder ?? [], (g) => g.id));
  /** Lit when streaming, pulsing amber while joining, red when a selected channel failed. */
  protected readonly leds = computed(() => {
    const s = this.state();
    const leds = new Map<string, Led>();
    for (const id of s.joined) leds.set(id, 'on');
    for (const id of s.joining) leds.set(id, 'joining');
    for (const id of Object.keys(s.failed)) if (s.outputs.includes(id)) leds.set(id, 'error');
    return leds;
  });
  protected readonly hint = computed(() => {
    const s = this.state().status;
    return s === 'connecting' ? 'Connecting to Discord…' : s === 'error' ? 'Discord connection failed' : 'Connect Discord for more outputs';
  });
  protected readonly brokenIcons = signal<ReadonlySet<string>>(new Set());

  protected move(from: string, to: string): void {
    const ids = this.guilds().map((g) => g.id);
    moveItemInArray(ids, ids.indexOf(from), ids.indexOf(to));
    void this.settings.set({ guildOrder: ids });
  }

  protected iconFailed(id: string): void {
    this.brokenIcons.update((s) => new Set(s).add(id));
  }

  protected initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  }
}
