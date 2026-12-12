import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { has } from '../crates/crate-filter';
import type { Soundboard, SoundboardSound } from '../../../shared/data';
import { CollectionActions } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { trackName } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reveal } from '../core/reveal';
import { LibraryStore } from '../library/library-store';
import { SoundboardPlayer } from './soundboard-player';

@Component({
  selector: 'ekho-soundboard-page',
  imports: [CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger, RouterLink, PluralPipe, KeyClick],
  template: `
    @if (board(); as b) {
      <div class="page">
        <div class="collection-head">
          <button class="icon-btn" type="button" title="All soundboards" routerLink="/soundboards">
            <span aria-hidden="true" class="icon">arrow_back</span>
          </button>
          <h1>
            {{ b.name }}
            <button class="icon-btn" type="button" title="Rename" (click)="actions.rename('soundboards', b)">
              <span aria-hidden="true" class="icon">edit</span>
            </button>
          </h1>
          <span class="sub">{{ b.sounds.length | plural: 'sound' }}</span>
        </div>
        <div class="toolbar">
          <button
            class="btn"
            type="button"
            [class.primary]="player.playingOnBoard(b.id)"
            [disabled]="!player.playingOnBoard(b.id)"
            (click)="player.stopBoard(b.id)"
          >
            <span aria-hidden="true" class="icon">stop</span>Stop all
          </button>
          <button
            class="btn"
            type="button"
            [class.on]="allLoop()"
            [disabled]="!b.sounds.length"
            [title]="allLoop() ? 'Turn loop off for every sound' : 'Turn loop on for every sound'"
            (click)="toggleLoopAll()"
          >
            <span aria-hidden="true" class="icon">repeat</span>Loop all
          </button>
          <button class="btn" type="button" [disabled]="!b.sounds.length" (click)="resetVolumes()">
            <span aria-hidden="true" class="icon">tune</span>Reset sound volumes
          </button>
          <span class="spacer"></span>
          <a class="btn" routerLink="/library" [queryParams]="{ addTo: 'soundboard:' + b.id }"
            ><span aria-hidden="true" class="icon">add</span>Add sounds</a
          >
          <button class="btn danger" type="button" (click)="actions.remove('soundboards', b, true)">
            <span aria-hidden="true" class="icon">delete</span>Delete
          </button>
        </div>

        @if (b.sounds.length === 0) {
          <div class="empty-state">
            <span aria-hidden="true" class="icon">library_music</span>
            <p>This soundboard is empty. Add sounds from your library.</p>
            <a class="btn primary" routerLink="/library" [queryParams]="{ addTo: 'soundboard:' + b.id }"
              ><span aria-hidden="true" class="icon">add</span>Add sounds</a
            >
          </div>
        } @else {
          <div class="searchbar">
            <span aria-hidden="true" class="icon">search</span>
            <input
              class="input search"
              type="search"
              placeholder="Search sounds"
              aria-label="Search sounds"
              [value]="search()"
              #searchBox
              (input)="search.set(searchBox.value)"
            />
          </div>
          @if (shown().length === 0) {
            <div class="empty-state">
              <span aria-hidden="true" class="icon">search_off</span>
              <p>No sounds match.</p>
              <button class="btn" type="button" (click)="search.set('')">Clear search</button>
            </div>
          } @else {
            <div class="grid">
              @for (r of shown(); track r.sound.id) {
                <div
                  class="card sound"
                  role="button"
                  ekhoKeyClick
                  [cdkContextMenuTriggerFor]="menu"
                  [attr.data-reveal]="r.sound.id"
                  [class.playing]="player.isPlaying(r.sound.id)"
                  [class.missing]="r.missing"
                  [attr.title]="r.missing ? 'Missing from the library: ' + r.sound.path : null"
                  (click)="player.toggle(b.id, r.sound.id)"
                >
                  <div class="top">
                    <span aria-hidden="true" class="icon state filled">{{
                      player.isPlaying(r.sound.id) ? 'stop_circle' : 'play_circle'
                    }}</span>
                    <span class="title" [attr.title]="r.missing ? null : r.sound.path">{{ r.name }}</span>
                  </div>
                  <div class="controls" (click)="$event.stopPropagation()">
                    <button
                      class="icon-btn"
                      type="button"
                      title="Loop"
                      [class.active]="r.sound.loop"
                      [attr.aria-pressed]="r.sound.loop"
                      (click)="patch(r.sound.id, { loop: !r.sound.loop })"
                    >
                      <span aria-hidden="true" class="icon">repeat</span>
                    </button>
                    <input
                      class="slider"
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      title="Sound volume"
                      [value]="r.sound.volume"
                      [style.--p.%]="r.sound.volume * 100"
                      #soundVol
                      (input)="patch(r.sound.id, { volume: +soundVol.value })"
                    />
                    <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu">
                      <span aria-hidden="true" class="icon">more_vert</span>
                    </button>
                    <ng-template #menu>
                      <div class="menu" cdkMenu>
                        @if (!r.missing) {
                          <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="reveal.inLibrary(r.sound.path)">
                            <span aria-hidden="true" class="icon">library_music</span>Show in library
                          </button>
                        }
                        <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="removeSound(r.sound.id)">
                          <span aria-hidden="true" class="icon">playlist_remove</span>Remove from soundboard
                        </button>
                      </div>
                    </ng-template>
                  </div>
                  @if (player.isPlaying(r.sound.id)) {
                    <span class="progress" [style.width.%]="player.progressOf(r.sound.id) * 100"></span>
                  }
                </div>
              }
            </div>
          }
        }
      </div>
    } @else {
      <div class="page">
        <div class="empty-state">
          <span aria-hidden="true" class="icon">search_off</span>
          <p>Soundboard not found.</p>
          <a class="btn" routerLink="/soundboards">Back to soundboards</a>
        </div>
      </div>
    }
  `,
  styles: `
    /* Sounds use --sound (cards, player bar chips and volume): primary buttons, sliders and active toggles here follow. */
    :host {
      --fill: var(--sound);
    }
    .btn.on {
      border-color: var(--sound);
      color: var(--sound);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 12px;
    }
    .sound {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-height: 84px;
      padding: 12px 14px 10px;
      overflow: hidden;
      cursor: pointer;
      transition:
        background 0.15s,
        border-color 0.15s,
        box-shadow 0.15s;
      &:hover {
        background: var(--bg-tray);
      }
      &.playing {
        border-color: var(--sound);
        box-shadow:
          0 0 14px color-mix(in srgb, var(--sound) 45%, transparent),
          inset 0 0 18px color-mix(in srgb, var(--sound) 10%, transparent);
      }
      // Faded contents and a half-strength red border, like every missing track: the card itself keeps full opacity, so its
      // focus ring does too.
      &.missing {
        border-color: color-mix(in srgb, var(--danger) 50%, transparent);
        cursor: not-allowed;
        > * {
          opacity: 0.5;
        }
        .title {
          text-decoration: line-through;
        }
      }
    }
    .top {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .state {
      font-size: 24px;
      color: var(--text-faint);
    }
    .playing .state {
      color: var(--sound);
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .controls {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-top: auto;
      .slider {
        flex: 1;
        min-width: 40px;
        margin: 0 4px;
      }
      .icon-btn {
        width: 28px;
        height: 28px;
      }
    }
    .progress {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 3px;
      background: var(--sound);
      box-shadow: 0 0 8px var(--sound);
      transition: width 0.1s linear;
    }
  `,
})
export class SoundboardPage {
  /** Route param. */
  readonly id = input.required<string>();

  protected readonly store = inject(DataStore);
  protected readonly player = inject(SoundboardPlayer);
  private readonly library = inject(LibraryStore);
  private readonly dialogs = inject(DialogService);
  protected readonly actions = inject(CollectionActions);
  protected readonly reveal = inject(Reveal);

  protected readonly board = computed(() => this.store.data().soundboards.find((b) => b.id === this.id()));

  /** The board's sounds sorted by name. */
  protected readonly sounds = computed(() =>
    (this.board()?.sounds ?? [])
      .map((sound) => ({ sound, name: trackName(sound.path), missing: this.library.isMissing(sound.path) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
  );
  // ponytail: not remembered: a one-word search is quick to retype, and a stale one would silently hide sounds.
  protected readonly search = linkedSignal({ source: this.id, computation: () => '' });
  protected readonly shown = computed(() => {
    const q = this.search().trim();
    return q ? this.sounds().filter((r) => has(r.name, q)) : this.sounds();
  });

  constructor() {
    // Asked to reveal a sound the search hides (a player bar chip): clear the search so it can be scrolled to.
    effect(() => {
      const id = this.reveal.target();
      untracked(() => {
        if (id && this.board()?.sounds.some((s) => s.id === id) && !this.shown().some((r) => r.sound.id === id)) this.search.set('');
      });
    });
  }

  // --- edits
  protected patch(soundId: string, p: Partial<SoundboardSound>): void {
    this.updateBoard((b) => ({ ...b, sounds: b.sounds.map((s) => (s.id === soundId ? { ...s, ...p } : s)) }));
  }
  protected readonly allLoop = computed(() => {
    const sounds = this.board()?.sounds ?? [];
    return sounds.length > 0 && sounds.every((s) => s.loop);
  });
  /** All looping -> all off; otherwise all on. Playing sounds pick it up live. */
  protected toggleLoopAll(): void {
    const loop = !this.allLoop();
    this.updateBoard((b) => ({ ...b, sounds: b.sounds.map((s) => ({ ...s, loop })) }));
  }

  private updateBoard(fn: (b: Soundboard) => Soundboard): void {
    this.store.updateSoundboard(this.id(), fn);
  }

  protected async resetVolumes(): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: 'Reset sound volumes',
      message: 'Every sound on this soundboard will go back to 100% volume.',
      okText: 'Reset',
    });
    if (ok) this.updateBoard((b) => ({ ...b, sounds: b.sounds.map((s) => ({ ...s, volume: 1 })) }));
  }

  protected removeSound(soundId: string): void {
    this.updateBoard((b) => ({ ...b, sounds: b.sounds.filter((s) => s.id !== soundId) }));
  }
}
