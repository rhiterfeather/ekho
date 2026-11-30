import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';
import { CratePlayer } from '../crates/crate-player';
import { SoundboardNowPlaying } from '../soundboards/soundboard-now-playing';
import { PlaylistPlayer } from './playlist-player';

function formatTime(s: number): string {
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
        @if (cr.crate(); as c) {
          <span class="title" [title]="cr.title() ?? ''">{{ cr.title() }}</span>
          <a class="list" [routerLink]="['/crates', c.id]" (click)="tabs.showHome()"><span class="icon">inventory_2</span>{{ c.name }}</a>
        } @else if (pl.playlist(); as p) {
          <span class="title" [title]="pl.title() ?? ''">{{ pl.title() }}</span>
          <a class="list" [routerLink]="['/playlists', p.id]" (click)="tabs.showHome()">{{ p.name }}</a>
        } @else {
          <span class="title idle">Nothing playing</span>
        }
      </div>

      <div class="center">
        <div class="btns">
          <button class="icon-btn" [class.active]="!crate() && pl.playlist()?.shuffle" [disabled]="!pl.playlist()" title="Shuffle" (click)="pl.toggleShuffle()">
            <span class="icon">shuffle</span>
          </button>
          <button class="icon-btn" [disabled]="!pl.playlist()" title="Previous" (click)="pl.previous()">
            <span class="icon filled">skip_previous</span>
          </button>
          <button class="icon-btn accent" [disabled]="!active()" [title]="deck().playing() ? 'Pause' : 'Play'" (click)="deck().toggle()">
            <span class="icon filled">{{ deck().playing() ? 'pause' : 'play_arrow' }}</span>
          </button>
          <button class="icon-btn" [disabled]="!pl.playlist()" title="Next" (click)="pl.next()">
            <span class="icon filled">skip_next</span>
          </button>
          <button class="icon-btn" [class.active]="loop()" [disabled]="!active()" [title]="crate() ? 'Loop this track' : 'Loop'" (click)="deck().toggleLoop()">
            <span class="icon">repeat</span>
          </button>
        </div>
        <div class="scrub">
          <span class="mono time">{{ fmt(deck().currentTime()) }}</span>
          <input
            class="slider seek"
            type="range"
            min="0"
            step="0.1"
            aria-label="Seek"
            [max]="deck().duration() || 1"
            [value]="deck().currentTime()"
            [disabled]="!active() || !deck().duration()"
            [style.--p]="seekPct() + '%'"
            #seekBar (input)="deck().seek(+seekBar.value)"
          />
          <span class="mono time">{{ fmt(deck().duration()) }}</span>
        </div>
      </div>

      <div class="vol">
        <button class="icon-btn" [class.active]="deck().muted()" title="Mute" (click)="deck().muted.set(!deck().muted())">
          <span class="icon">{{ deck().muted() || volume() === 0 ? 'volume_off' : volume() < 0.5 ? 'volume_down' : 'volume_up' }}</span>
        </button>
        <input
          class="slider"
          type="range"
          min="0"
          max="1"
          step="0.01"
          [attr.aria-label]="crate() ? 'Crate volume' : 'Playlist volume'"
          [value]="volume()"
          [disabled]="!active()"
          [style.--p]="volume() * 100 + '%'"
          #volBar (input)="deck().setVolume(+volBar.value)"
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
      .icon {
        margin-right: 4px;
        font-size: 14px;
        vertical-align: -2px;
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
  protected readonly cr = inject(CratePlayer);
  protected readonly tabs = inject(BrowserTabs);
  protected readonly fmt = formatTime;
  /** The crate holds the music deck (otherwise the playlist player, playing or idle). */
  protected readonly crate = computed(() => this.cr.crate() !== null);
  /** Transport, scrubber and volume act on whichever player holds the deck; both have the same members. */
  protected readonly deck = computed<PlaylistPlayer | CratePlayer>(() => (this.crate() ? this.cr : this.pl));
  protected readonly active = computed(() => this.crate() || this.pl.playlist() !== null);
  protected readonly volume = computed(() => (this.crate() ? this.cr.crate()!.volume : (this.pl.playlist()?.volume ?? 1)));
  protected readonly loop = computed(() => (this.crate() ? !!this.cr.track()?.loop : !!this.pl.playlist()?.loop));
  protected readonly seekPct = computed(() => (this.deck().duration() ? (this.deck().currentTime() / this.deck().duration()) * 100 : 0));
}
