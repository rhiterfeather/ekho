import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Soundboard, SoundboardSound } from '../../../shared/data';
import { BrowserTabs } from '../browser/browser-tabs';
import { CollectionActions } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { trackName } from '../core/media';
import { PluralPipe } from '../core/plural';
import { LibraryStore } from '../library/library-store';
import { SoundboardPlayer } from './soundboard-player';

@Component({
  selector: 'echo-soundboard-page',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, RouterLink, PluralPipe, KeyClick],
  template: `
    @if (board(); as b) {
      <div class="page">
        <div class="head">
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
          <button class="btn" type="button" [disabled]="!b.sounds.length" (click)="resetVolumes()">
            <span aria-hidden="true" class="icon">tune</span>Reset sound volumes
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
          <button class="btn" type="button" [disabled]="!player.playingOnBoard(b.id)" (click)="player.stopBoard(b.id)">
            <span aria-hidden="true" class="icon">stop</span>Stop all
          </button>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="addTracks()"><span aria-hidden="true" class="icon">add</span>Add sounds</button>
          <button class="btn danger" type="button" (click)="actions.remove('soundboards', b, true)">
            <span aria-hidden="true" class="icon">delete</span>Delete
          </button>
        </div>

        @if (b.sounds.length === 0) {
          <div class="empty-state">
            <span aria-hidden="true" class="icon">library_music</span>
            <p>This board is empty. Add sounds from your library.</p>
            <button class="btn primary" type="button" (click)="addTracks()">
              <span aria-hidden="true" class="icon">add</span>Add sounds
            </button>
          </div>
        } @else {
          <div class="grid">
            @for (r of sounds(); track r.sound.id) {
              <div
                class="card sound"
                role="button"
                echoKeyClick
                [class.playing]="player.isPlaying(r.sound.id)"
                [class.missing]="r.missing"
                (click)="player.toggle(b.id, r.sound.id)"
              >
                <div class="top">
                  <span aria-hidden="true" class="icon state filled">{{
                    player.isPlaying(r.sound.id) ? 'stop_circle' : 'play_circle'
                  }}</span>
                  <span class="title" [title]="r.sound.path">{{ r.name }}</span>
                  @if (r.missing) {
                    <span class="badge miss">missing</span>
                  }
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
                      <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="removeSound(r.sound.id)">
                        <span aria-hidden="true" class="icon">playlist_remove</span>Remove from board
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
    .head {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
      h1 {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 22px;
        font-weight: 600;
      }
    }
    .sub {
      color: var(--text-dim);
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 16px;
    }
    .btn.on {
      border-color: var(--yellow);
      color: var(--yellow);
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
        border-color 0.15s,
        box-shadow 0.15s;
      &:hover {
        border-color: var(--text-faint);
      }
      &.playing {
        border-color: var(--green);
        box-shadow:
          0 0 14px color-mix(in srgb, var(--green) 45%, transparent),
          inset 0 0 18px color-mix(in srgb, var(--green) 10%, transparent);
      }
      &.missing {
        opacity: 0.5;
        cursor: not-allowed;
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
      color: var(--green);
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .badge.miss {
      background: color-mix(in srgb, var(--red) 22%, transparent);
      color: var(--red);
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
      background: var(--green);
      box-shadow: 0 0 8px var(--green);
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
  private readonly router = inject(Router);
  private readonly tabs = inject(BrowserTabs);

  protected readonly board = computed(() => this.store.data().soundboards.find((b) => b.id === this.id()));

  /** The board's sounds sorted by name. */
  protected readonly sounds = computed(() =>
    (this.board()?.sounds ?? [])
      .map((sound) => ({ sound, name: trackName(sound.path), missing: this.library.isMissing(sound.path) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
  );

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
      message: 'Set every sound on this board to 100%, so each plays at exactly the Sounds volume?',
      okText: 'Reset',
    });
    if (ok) this.updateBoard((b) => ({ ...b, sounds: b.sounds.map((s) => ({ ...s, volume: 1 })) }));
  }

  protected removeSound(soundId: string): void {
    this.updateBoard((b) => ({ ...b, sounds: b.sounds.filter((s) => s.id !== soundId) }));
  }

  protected addTracks(): void {
    this.tabs.showHome();
    void this.router.navigate(['/library'], { queryParams: { addTo: 'soundboard:' + this.id() } });
  }
}
