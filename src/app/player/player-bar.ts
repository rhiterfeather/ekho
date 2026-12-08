import { Component, DestroyRef, ElementRef, computed, effect, inject, resource, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';
import { DataStore } from '../core/data-store';
import { ekho } from '../core/ekho';
import { formatTime } from '../core/format-time';
import { artUrl, tileColors } from '../core/media';
import { Reveal } from '../core/reveal';
import { CratePlayer } from '../crates/crate-player';
import { SoundboardNowPlaying } from '../soundboards/soundboard-now-playing';
import type { DeckPlayer } from './music-deck';
import { Aura, gradientSwatches, palette, type Rgb, type Swatch } from './aura';
import { PlaylistPlayer } from './playlist-player';
import { Volumes } from './volumes';

const css = ([r, g, b]: readonly number[]) => `rgb(${r} ${g} ${b})`;

/**
 * A tile image's average color (the player's tint) and main colors, most common first (the thumbnail's aura). Art is
 * served with CORS (media-protocol.ts), so the canvas can be read.
 */
async function artColors(art: string): Promise<{ average: string; swatches: Swatch[] }> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = artUrl(art);
  await img.decode();
  // 128x128, smoothed in high quality: every pixel of the image counts, and a small highlight (a lit window) still keeps
  // a core of its own color instead of being averaged into its surroundings. Once per image, a few milliseconds.
  const n = 128;
  const ctx = new OffscreenCanvas(n, n).getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, n, n);
  const px = ctx.getImageData(0, 0, n, n).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k];
  return { average: css(sum.map((s) => Math.round(s / (n * n)))), swatches: palette(px, 5) };
}

const hexRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
/** The tile gradient's ground (styles.scss --bg-1) and icon color (.tile > .art), for tiles without an image. */
const BG_1: Rgb = [0x1f, 0x1b, 0x16];
const ICON: Rgb = [0xfb, 0xf1, 0xc7];

/** The aura canvas's size in pixels: the 48px thumb at the screen's pixel density (as of startup). */
const AURA = Math.round(48 * devicePixelRatio);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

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
    <div class="row" [style.--tint]="tint()">
      <div class="now">
        @if (collection(); as c) {
          <!-- Under the aura, its ground color: what shows if WebGL can't paint (see Aura). Set
               here, not on the canvas: Chromium doesn't paint a WebGL canvas's own background. -->
          <div class="thumb" aria-hidden="true" [style.background]="auraGround()">
            @if (swatches()) {
              <canvas class="aura" #aura [width]="auraSize" [height]="auraSize"></canvas>
            } @else {
              <span class="icon">{{ crate() ? 'inventory_2' : 'queue_music' }}</span>
            }
          </div>
        }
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
    /* 126px (8 + 32 + 6 + 72 + 8) until the sound chips wrap: the bar grows upward, so the music row and both volume
       controls stay put. Both volume sliders end 20px from the window edge (8px inset + 12px padding). */
    :host {
      display: block;
    }
    /* Sound tray: a pill while it holds one row of chips; more rows make it a rounded rectangle. */
    .boards {
      display: flex;
      align-items: flex-end; /* the volume control stays on the bottom chip row, right above the music volume */
      min-width: 0;
      margin: 8px 8px 0;
      padding-right: 12px;
      border-radius: 16px;
      background: var(--bg-tray);
      overflow: hidden;
    }
    /* --tint: the playing collection's color (its image's average, else its tile color); unset = no tint. */
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 560px) minmax(0, 1fr);
      align-items: center;
      gap: 24px;
      height: 72px;
      margin: 6px 8px 8px;
      padding: 0 12px;
      border-radius: 10px;
      background: linear-gradient(
        90deg,
        color-mix(in srgb, oklch(from var(--tint) 0.72 calc(c * 1.6) h) 18%, transparent),
        transparent 45%
      );
    }
    .now {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    /* The aura (aura.ts) of the image's colors, or of the tile's gradient without one; the icon while an image loads. */
    .thumb {
      position: relative;
      display: grid;
      place-items: center;
      flex: none;
      width: 48px;
      height: 48px;
      border-radius: 8px;
      overflow: hidden;
      background: var(--bg-3);
      color: var(--text-bright);
      .icon {
        font-size: 24px;
        opacity: 0.8;
      }
    }
    .aura {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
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
  private readonly store = inject(DataStore);
  protected readonly fmt = formatTime;
  /** The crate holds the music deck (otherwise the playlist player, playing or idle). */
  protected readonly crate = computed(() => this.cr.crate() !== null);
  /** The crate or playlist on the deck, for the thumbnail and tint. */
  protected readonly collection = computed(() => this.cr.crate() ?? this.pl.playlist());
  /** Its tile's gradient color, as on its list page (null while it has an image). */
  protected readonly tileColor = computed(() => {
    const c = this.collection();
    if (!c) return null;
    const list = this.crate() ? this.store.data().crates : this.store.data().playlists;
    return tileColors(list)[list.findIndex((x) => x.id === c.id)] ?? null;
  });
  private readonly artLoad = resource({ params: () => this.collection()?.art, loader: ({ params }) => artColors(params) });
  /** The image's colors; null while loading, unreadable or without an image. */
  protected readonly art = computed(() => (this.collection()?.art && this.artLoad.hasValue() ? this.artLoad.value() : null));
  /** The aura's colors: the image's, else the tile gradient's and its icon's. Null while an image is loading (or has none). */
  protected readonly swatches = computed(() => {
    const color = this.tileColor();
    if (color) return gradientSwatches(hexRgb(color), BG_1, ICON);
    const fromArt = this.art()?.swatches;
    return fromArt?.length ? fromArt : null;
  });
  protected readonly tint = computed(() => (this.collection()?.art ? (this.art()?.average ?? null) : this.tileColor()));
  protected readonly auraSize = AURA;
  protected readonly auraGround = computed(() => {
    const s = this.swatches();
    return s ? css(s[0].rgb) : null;
  });
  private readonly auraCanvas = viewChild<ElementRef<HTMLCanvasElement>>('aura');
  /** Seconds of aura motion so far: advances only while the music plays, so pausing freezes it where it is. */
  private auraTime = 0;
  /** The aura's painter, for the canvas it paints (a new one each time the canvas is recreated). */
  private aura: Aura | null = null;
  /** False while Ekho's window is minimized or hidden: the aura stops there. */
  private readonly onScreen = signal(true);

  /** Transport and scrubber act on whichever player holds the deck. Volume is app-wide (Volumes). */
  protected readonly deck = computed<DeckPlayer>(() => (this.crate() ? this.cr : this.pl));
  protected readonly active = computed(() => this.crate() || this.pl.playlist() !== null);
  protected readonly loop = computed(() => (this.crate() ? !!this.cr.track()?.loop : !!this.pl.playlist()?.loop));
  protected readonly seekPct = computed(() => (this.deck().duration() ? (this.deck().currentTime() / this.deck().duration()) * 100 : 0));

  constructor() {
    inject(DestroyRef).onDestroy(ekho.on('app:window-shown', (v) => this.onScreen.set(v)));
    // Paints the aura: up to 30 times a second while the music plays, Ekho is on screen and motion isn't reduced; else once.
    effect((onCleanup) => {
      const canvas = this.auraCanvas()?.nativeElement;
      if (this.aura?.canvas !== canvas) {
        this.aura?.dispose();
        this.aura = canvas ? new Aura(canvas) : null;
      }
      const aura = this.aura;
      const swatches = this.swatches();
      if (!aura || !swatches?.length) return;
      aura.setSwatches(swatches);
      const moving = this.deck().playing() && this.onScreen() && !reducedMotion.matches;
      let last = performance.now();
      let frame = 0;
      const paint = (now: number) => {
        // ponytail: capped at a quarter second, so a window coming back from the background doesn't jump ahead.
        if (moving) this.auraTime += Math.min(0.25, (now - last) / 1000);
        last = now;
        aura.draw(this.auraTime);
        if (moving) frame = requestAnimationFrame(skip);
      };
      // A slow drift on a 48 px thumbnail: 30 frames a second look the same as a 144 Hz display's every frame.
      const skip = (now: number) => (now - last < 1000 / 31 ? (frame = requestAnimationFrame(skip)) : paint(now));
      paint(last);
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }

  protected volIcon(muted: boolean, v: number): string {
    return muted || v === 0 ? 'volume_off' : v < 0.5 ? 'volume_down' : 'volume_up';
  }
}
