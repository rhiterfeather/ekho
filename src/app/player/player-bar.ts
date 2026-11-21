import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';
import { SoundboardNowPlaying } from '../soundboards/soundboard-now-playing';
import { PlaylistPlayer } from './playlist-player';

export function formatTime(s: number): string {
  const t = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

@Component({
  selector: 'echo-player-bar',
  imports: [SoundboardNowPlaying, RouterLink],
  template: `
    <div class="boards"><echo-soundboard-now-playing /></div>
    <div class="row">
      <div class="info">
        @if (pl.playlist(); as p) {
          <span class="title" [title]="pl.title() ?? ''">{{ pl.title() }}</span>
          <a class="list" [routerLink]="['/playlists', p.id]" (click)="tabs.showHome()">{{ p.name }}</a>
        } @else {
          <span class="title idle">Nothing playing</span>
        }
      </div>

      <div class="center">
        <div class="btns">
          <button class="icon-btn" [class.active]="pl.playlist()?.shuffle" [disabled]="!pl.playlist()" title="Shuffle" (click)="pl.toggleShuffle()">
            <span class="icon">shuffle</span>
          </button>
          <button class="icon-btn" [disabled]="!pl.playlist()" title="Previous" (click)="pl.previous()">
            <span class="icon filled">skip_previous</span>
          </button>
          <button class="icon-btn main" [disabled]="!pl.playlist()" [title]="pl.playing() ? 'Pause' : 'Play'" (click)="pl.toggle()">
            <span class="icon filled">{{ pl.playing() ? 'pause' : 'play_arrow' }}</span>
          </button>
          <button class="icon-btn" [disabled]="!pl.playlist()" title="Next" (click)="pl.next()">
            <span class="icon filled">skip_next</span>
          </button>
          <button class="icon-btn" [class.active]="pl.playlist()?.loop" [disabled]="!pl.playlist()" title="Loop" (click)="pl.toggleLoop()">
            <span class="icon">repeat</span>
          </button>
        </div>
        <div class="scrub">
          <span class="mono time">{{ fmt(pl.currentTime()) }}</span>
          <input
            class="slider seek"
            type="range"
            min="0"
            step="0.1"
            aria-label="Seek"
            [max]="pl.duration() || 1"
            [value]="pl.currentTime()"
            [disabled]="!pl.playlist() || !pl.duration()"
            [style.--p]="seekPct() + '%'"
            (input)="pl.seek(+$any($event.target).value)"
          />
          <span class="mono time">{{ fmt(pl.duration()) }}</span>
        </div>
      </div>

      <div class="vol">
        <button class="icon-btn" [class.active]="pl.muted()" title="Mute" (click)="pl.muted.set(!pl.muted())">
          <span class="icon">{{ pl.muted() || volume() === 0 ? 'volume_off' : volume() < 0.5 ? 'volume_down' : 'volume_up' }}</span>
        </button>
        <input
          class="slider"
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label="Playlist volume"
          [value]="volume()"
          [disabled]="!pl.playlist()"
          [style.--p]="volume() * 100 + '%'"
          (input)="pl.setVolume(+$any($event.target).value)"
        />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 105px; /* fixed: 32 + 72 + 1px divider, it must not jump */
      background: var(--bg-1);
    }
    .boards {
      height: 32px;
      min-width: 0;
      border-bottom: 1px solid var(--border);
      overflow: hidden;
    }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 560px) minmax(0, 1fr);
      align-items: center;
      gap: 24px;
      height: 72px;
      padding: 0 20px;
    }
    .info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
      &.idle {
        color: var(--text-faint);
        font-weight: 500;
      }
    }
    .list {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-dim);
      font-size: 12px;
      &:hover {
        color: var(--neon-cyan);
      }
    }
    .center {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .btns {
      display: flex;
      justify-content: center;
      gap: 6px;
    }
    .icon-btn.active {
      filter: drop-shadow(0 0 5px var(--neon-cyan));
    }
    .icon-btn.main {
      background: var(--neon-cyan);
      color: #06222a;
      &:hover:not(:disabled) {
        background: color-mix(in srgb, var(--neon-cyan) 85%, white);
        color: #06222a;
        box-shadow: var(--glow);
      }
    }
    .scrub {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .seek {
      flex: 1;
      min-width: 0;
    }
    .time {
      width: 38px;
      color: var(--text-dim);
      font-size: 11.5px;
      &:first-child {
        text-align: right;
      }
    }
    .vol {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      .slider {
        width: 120px;
      }
    }
  `,
})
export class PlayerBar {
  protected readonly pl = inject(PlaylistPlayer);
  protected readonly tabs = inject(BrowserTabs);
  protected readonly fmt = formatTime;
  protected readonly volume = computed(() => this.pl.playlist()?.volume ?? 1);
  protected readonly seekPct = computed(() => (this.pl.duration() ? (this.pl.currentTime() / this.pl.duration()) * 100 : 0));
}
