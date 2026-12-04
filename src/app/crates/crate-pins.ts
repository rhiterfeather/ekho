import { Component, computed, inject, input } from '@angular/core';
import type { Crate } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { KeyClick } from '../core/key-click';
import { trackName } from '../core/media';
import { LibraryStore } from '../library/library-store';
import { EqBars } from '../player/eq-bars';
import { CratePlayer } from './crate-player';

/** A crate's pinned tracks, in pin order: a strip of chips that play (or stop) their track. Hidden while nothing is pinned. */
@Component({
  selector: 'echo-crate-pins',
  imports: [EqBars, KeyClick],
  host: { role: 'group', 'aria-label': 'Pinned tracks', '[hidden]': '!chips().length' },
  template: `
    <span aria-hidden="true" class="icon pin-ic filled">push_pin</span>
    @for (p of chips(); track p.id) {
      <div
        class="pin"
        role="button"
        echoKeyClick
        [class.playing]="player.isCurrent(p.id)"
        [class.missing]="p.missing"
        [title]="p.path"
        (click)="player.toggleTrack(crate().id, p.id)"
      >
        @if (player.isCurrent(p.id)) {
          <echo-eq-bars [playing]="player.playing()" />
        }
        <span class="name">{{ p.name }}</span>
        <button class="x" type="button" title="Unpin" (click)="$event.stopPropagation(); store.toggleCratePin(crate().id, p.id)">
          <span aria-hidden="true" class="icon">close</span>
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 14px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg-1);
      &[hidden] {
        display: none;
      }
    }
    .pin-ic {
      color: var(--yellow);
      font-size: 18px;
    }
    .pin {
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: 240px;
      height: 28px;
      padding: 0 4px 0 12px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--bg-2);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      &:hover {
        border-color: var(--text-faint);
      }
      &.playing {
        border-color: var(--yellow);
        background: color-mix(in srgb, var(--yellow) 12%, var(--bg-2));
        color: var(--yellow);
        box-shadow: 0 0 8px color-mix(in srgb, var(--yellow) 30%, transparent);
      }
      &.missing {
        opacity: 0.5;
        cursor: not-allowed;
      }
      echo-eq-bars {
        font-size: 13px;
      }
      .name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .x {
        display: inline-flex;
        padding: 2px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--text-dim);
        cursor: pointer;
        .icon {
          font-size: 15px;
        }
        &:hover {
          background: var(--bg-3);
          color: var(--red);
        }
      }
    }
  `,
})
export class CratePins {
  readonly crate = input.required<Crate>();

  protected readonly store = inject(DataStore);
  protected readonly player = inject(CratePlayer);
  private readonly library = inject(LibraryStore);

  protected readonly chips = computed(() => {
    const c = this.crate();
    const byId = new Map(c.tracks.map((t) => [t.id, t]));
    return c.pins.flatMap((id) => {
      const t = byId.get(id);
      return t ? [{ id, path: t.path, name: trackName(t.path), missing: this.library.isMissing(t.path) }] : [];
    });
  });
}
