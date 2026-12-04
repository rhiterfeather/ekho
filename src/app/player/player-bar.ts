import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';
import { Reveal } from '../core/reveal';
import { CratePlayer } from '../crates/crate-player';
import { SoundboardNowPlaying } from '../soundboards/soundboard-now-playing';
import type { DeckPlayer } from './music-deck';
import { PlaylistPlayer } from './playlist-player';
import { Volumes } from './volumes';

function formatTime(s: number): string {
  const t = Math.max(0, Math.floor(Number.isFinite(s) ? s : 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

@Component({
  selector: 'ekho-player-bar',
  imports: [SoundboardNowPlaying, RouterLink],
  template: `
    <div class="boards">
      <ekho-soundboard-now-playing />
      <div class="vol sounds">
        <button
          class="icon-btn"
          [class.active]="v.soundsMuted()"
          [title]="v.soundsMuted() ? 'Unmute sounds' : 'Mute sounds'"
          (click)="v.soundsMuted.set(!v.soundsMuted())"
        >
          <span aria-hidden="true" class="icon">{{ volIcon(v.soundsMuted(), v.sounds()) }}</span>
        </button>
        <input
          class="slider"
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label="Sounds volume"
          title="Sounds volume"
          [value]="v.sounds()"
          [style.--p]="v.sounds() * 100 + '%'"
          #soundsBar
          (input)="v.sounds.set(+soundsBar.value)"
          (change)="v.save()"
        />
      </div>
    </div>
    <div class="row">
      <div class="info">
        @if (cr.crate(); as c) {
          <button
            class="title"
            type="button"
            [title]="'Show in the crate: ' + cr.title()"
            (click)="reveal.go(['/crates', c.id], cr.trackId()!)"
          >
            {{ cr.title() }}
          </button>
          <a class="list" [routerLink]="['/crates', c.id]" (click)="tabs.showHome()"
            ><span aria-hidden="true" class="icon">inventory_2</span>{{ c.name }}</a
          >
        } @else if (pl.playlist(); as p) {
          <button
            class="title"
            type="button"
            [title]="'Show in the playlist: ' + pl.title()"
            (click)="reveal.go(['/playlists', p.id], pl.entryId()!)"
          >
            {{ pl.title() }}
          </button>
          <a class="list" [routerLink]="['/playlists', p.id]" (click)="tabs.showHome()">{{ p.name }}</a>
        } @else {
          <span class="title idle">Nothing playing</span>
        }
      </div>

      <div class="center">
        <div class="btns">
          <button
            class="icon-btn"
            [class.active]="pl.playlist()?.shuffle"
            [attr.aria-pressed]="!!pl.playlist()?.shuffle"
            [disabled]="!pl.playlist()"
            title="Shuffle"
            (click)="pl.toggleShuffle()"
          >
            <span aria-hidden="true" class="icon">shuffle</span>
          </button>
          <button class="icon-btn" [disabled]="!pl.playlist()" title="Previous" (click)="pl.previous()">
            <span aria-hidden="true" class="icon filled">skip_previous</span>
          </button>
          <button class="icon-btn accent" [disabled]="!active()" [title]="deck().playing() ? 'Pause' : 'Play'" (click)="deck().toggle()">
            <span aria-hidden="true" class="icon filled">{{ deck().playing() ? 'pause' : 'play_arrow' }}</span>
          </button>
          <button class="icon-btn" [disabled]="!pl.playlist()" title="Next" (click)="pl.next()">
            <span aria-hidden="true" class="icon filled">skip_next</span>
          </button>
          <button
            class="icon-btn"
            [class.active]="loop()"
            [attr.aria-pressed]="loop()"
            [disabled]="!active()"
            [title]="crate() ? 'Loop this track' : 'Loop'"
            (click)="deck().toggleLoop()"
          >
            <span aria-hidden="true" class="icon">repeat</span>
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
            #seekBar
            (input)="deck().seek(+seekBar.value)"
          />
          <span class="mono time">{{ fmt(deck().duration()) }}</span>
        </div>
      </div>

      <div class="vol">
        <button
          class="icon-btn"
          [class.active]="v.musicMuted()"
          [title]="v.musicMuted() ? 'Unmute music' : 'Mute music'"
          (click)="v.musicMuted.set(!v.musicMuted())"
        >
          <span aria-hidden="true" class="icon">{{ volIcon(v.musicMuted(), v.music()) }}</span>
        </button>
        <input
          class="slider"
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label="Music volume"
          title="Music volume"
          [value]="v.music()"
          [style.--p]="v.music() * 100 + '%'"
          #musicBar
          (input)="v.music.set(+musicBar.value)"
          (change)="v.save()"
        />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      /* 105px (32 + 72 + 1px divider) until the sound chips wrap: the bar grows upward, so the music row and both volume controls stay put */
      background: var(--bg-chrome);
    }
    .boards {
      display: flex;
      align-items: flex-end; /* the volume control stays on the bottom chip row, right above the music volume */
      min-width: 0;
      padding-right: 20px; /* the music row's padding: the two volume controls line up */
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
    button.title {
      align-self: flex-start; /* only the text is clickable, not the empty space after a short title */
      max-width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      &:hover {
        color: var(--yellow);
      }
    }
    .list {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-dim);
      font-size: 12px;
      &:hover {
        color: var(--yellow);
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
      &.sounds {
        flex: none;
        height: 32px;
        .icon-btn {
          width: 28px;
          height: 28px;
          margin: 0 2px; /* same center as the music mute button below */
          &.active {
            color: var(--green);
          }
        }
        .slider {
          --fill: var(--green);
        }
      }
    }
  `,
})
export class PlayerBar {
  protected readonly pl = inject(PlaylistPlayer);
  protected readonly cr = inject(CratePlayer);
  protected readonly tabs = inject(BrowserTabs);
  protected readonly reveal = inject(Reveal);
  protected readonly v = inject(Volumes);
  protected readonly fmt = formatTime;
  /** The crate holds the music deck (otherwise the playlist player, playing or idle). */
  protected readonly crate = computed(() => this.cr.crate() !== null);
  /** Transport and scrubber act on whichever player holds the deck. Volume is app-wide (Volumes). */
  protected readonly deck = computed<DeckPlayer>(() => (this.crate() ? this.cr : this.pl));
  protected readonly active = computed(() => this.crate() || this.pl.playlist() !== null);
  protected readonly loop = computed(() => (this.crate() ? !!this.cr.track()?.loop : !!this.pl.playlist()?.loop));
  protected readonly seekPct = computed(() => (this.deck().duration() ? (this.deck().currentTime() / this.deck().duration()) * 100 : 0));

  protected volIcon(muted: boolean, v: number): string {
    return muted || v === 0 ? 'volume_off' : v < 0.5 ? 'volume_down' : 'volume_up';
  }
}
