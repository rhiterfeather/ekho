import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';
import { KeyClick } from '../core/key-click';
import { SoundboardPlayer } from './soundboard-player';

/** One 32 px row inside the player bar: a chip per playing soundboard sound. */
@Component({
  selector: 'echo-soundboard-now-playing',
  imports: [KeyClick],
  template: `
    @for (p of player.playing(); track p.soundId) {
      <div class="np" role="button" echoKeyClick [title]="p.boardName + ' / ' + p.name" (click)="open(p.boardId)">
        <span class="name">{{ p.name }}</span>
        @if (p.loop) {
          <span class="icon loop">repeat</span>
        }
        <button type="button" class="stop" title="Stop" (click)="$event.stopPropagation(); player.stop(p.soundId)">
          <span class="icon">close</span>
        </button>
        <span class="bar" [style.width.%]="p.progress * 100"></span>
      </div>
    } @empty {
      <span class="none">No sounds playing</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      min-width: 0;
      height: 32px;
      padding: 0 12px;
      overflow-x: auto;
      overflow-y: hidden;
    }
    .none {
      color: var(--text-faint);
      font-size: 12px;
      white-space: nowrap;
    }
    .np {
      position: relative;
      display: flex;
      align-items: center;
      gap: 4px;
      flex: none;
      max-width: 220px;
      height: 24px;
      padding: 0 4px 0 10px;
      overflow: hidden;
      border: 1px solid color-mix(in srgb, var(--neon-lime) 50%, transparent);
      border-radius: 12px;
      background: color-mix(in srgb, var(--neon-lime) 10%, var(--bg-2));
      box-shadow: 0 0 8px color-mix(in srgb, var(--neon-lime) 25%, transparent);
      font-size: 12px;
      cursor: pointer;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .icon {
      font-size: 14px;
    }
    .loop {
      color: var(--neon-lime);
    }
    .stop {
      display: inline-flex;
      padding: 1px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text-dim);
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
        color: var(--neon-red);
      }
    }
    .bar {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 2px;
      background: var(--neon-lime);
      transition: width 0.1s linear;
    }
  `,
})
export class SoundboardNowPlaying {
  protected readonly player = inject(SoundboardPlayer);
  private readonly router = inject(Router);
  private readonly tabs = inject(BrowserTabs);

  protected open(boardId: string): void {
    this.tabs.showHome();
    void this.router.navigate(['/soundboards', boardId]);
  }
}
