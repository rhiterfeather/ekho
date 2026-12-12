import { Component, inject } from '@angular/core';
import { KeyClick } from '../core/key-click';
import { Reveal } from '../core/reveal';
import { SoundboardPlayer } from './soundboard-player';

/** Inside the player bar: a chip per playing soundboard sound, wrapping onto up to 3 rows of 32 px, then scrolling. */
@Component({
  selector: 'ekho-soundboard-now-playing',
  imports: [KeyClick],
  template: `
    @for (p of player.playing(); track p.soundId) {
      <div
        class="np"
        role="button"
        ekhoKeyClick
        [title]="p.boardName + ' / ' + p.name"
        (click)="reveal.go(['/soundboards', p.boardId], p.soundId)"
      >
        <span class="name">{{ p.name }}</span>
        @if (p.loop) {
          <span aria-hidden="true" class="icon">repeat</span>
        }
        <button type="button" class="stop" title="Stop" (click)="$event.stopPropagation(); player.stop(p.soundId)">
          <span aria-hidden="true" class="icon">close</span>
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
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      flex: 1;
      min-width: 0;
      max-height: 88px; /* 3 rows: 4 + 3 x 24 + 2 x 4 gap + 4 */
      padding: 4px 12px;
      overflow-x: hidden;
      overflow-y: auto;
    }
    .none {
      color: var(--text-faint);
      font-size: 12px;
      line-height: 24px;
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
      border: 1px solid color-mix(in srgb, var(--sound) 50%, transparent);
      border-radius: 12px;
      background: color-mix(in srgb, var(--sound) 10%, var(--bg-2));
      box-shadow: 0 0 8px color-mix(in srgb, var(--sound) 25%, transparent);
      color: var(--sound);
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
    .stop {
      display: inline-flex;
      padding: 1px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
        color: var(--danger);
      }
    }
    .bar {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 2px;
      background: var(--sound);
      transition: width 0.1s linear;
    }
  `,
})
export class SoundboardNowPlaying {
  protected readonly player = inject(SoundboardPlayer);
  protected readonly reveal = inject(Reveal);
}
