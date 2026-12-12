import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { Component, computed, inject, input, output } from '@angular/core';
import type { Crate } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { KeyClick } from '../core/key-click';
import { trackName } from '../core/media';
import { Reveal } from '../core/reveal';
import { LibraryStore } from '../library/library-store';
import { EqBars } from '../player/eq-bars';
import { CratePlayer } from './crate-player';

/** A crate's pinned tracks, in pin order: a strip of chips that play (or stop) their track. Hidden while nothing is pinned. */
@Component({
  selector: 'ekho-crate-pins',
  imports: [CdkContextMenuTrigger, CdkMenu, CdkMenuItem, EqBars, KeyClick],
  host: { role: 'group', 'aria-label': 'Pinned tracks', '[hidden]': '!chips().length' },
  template: `
    <span aria-hidden="true" class="icon pin-ic filled">push_pin</span>
    @for (p of chips(); track p.id) {
      <div
        class="pin"
        role="button"
        ekhoKeyClick
        [cdkContextMenuTriggerFor]="menu"
        [class.playing]="player.isCurrent(p.id)"
        [class.missing]="p.missing"
        [title]="p.missing ? 'Missing from the library: ' + p.path : p.path"
        (click)="player.toggleTrack(crate().id, p.id)"
      >
        @if (player.isCurrent(p.id)) {
          <ekho-eq-bars [playing]="player.playing()" />
        }
        <span class="name">{{ p.name }}</span>
        <button class="x" type="button" title="Unpin" (click)="$event.stopPropagation(); store.toggleCratePin(crate().id, p.id)">
          <span aria-hidden="true" class="icon">close</span>
        </button>
      </div>
      <ng-template #menu>
        <div class="menu" cdkMenu>
          <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="edit.emit(p.id)">
            <span aria-hidden="true" class="icon">edit</span>Edit details
          </button>
          @if (!p.missing) {
            <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="reveal.inLibrary(p.path)">
              <span aria-hidden="true" class="icon">library_music</span>Show in library
            </button>
          }
        </div>
      </ng-template>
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
      border-radius: var(--radius);
      background: var(--bg-2);
      &[hidden] {
        display: none;
      }
    }
    .pin-ic {
      color: var(--accent);
      font-size: 18px;
    }
    .pin {
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: 240px;
      height: 28px;
      padding: 0 4px 0 12px;
      border: 1px solid transparent; // accent while playing, danger when missing
      border-radius: 14px;
      background: var(--bg-3);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      &:hover {
        background: var(--bg-4);
      }
      &.playing {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 12%, var(--bg-3));
        color: var(--accent);
        box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 30%, transparent);
      }
      // Faded contents and a half-strength red border, like every missing track: the pin itself keeps full opacity, so its
      // focus ring does too.
      &.missing {
        border-color: color-mix(in srgb, var(--danger) 50%, transparent);
        cursor: not-allowed;
        > * {
          opacity: 0.5;
        }
      }
      ekho-eq-bars {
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
          color: var(--danger);
        }
      }
    }
  `,
})
export class CratePins {
  readonly crate = input.required<Crate>();
  /** "Edit details" on a pin: the track id. */
  readonly edit = output<string>();

  protected readonly reveal = inject(Reveal);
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
