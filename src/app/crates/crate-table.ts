import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, ElementRef, afterNextRender, inject, input, model, output } from '@angular/core';
import { Router } from '@angular/router';
import type { Category, CategoryValue, Crate, CrateTrack } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { KeyClick } from '../core/key-click';
import { Reveal } from '../core/reveal';
import { EqBars } from '../player/eq-bars';
import { nextSort, type Sort } from './crate-filter';
import { CratePlayer } from './crate-player';

/** The table's scroll when it left for a track's details or the categories page: restored when it comes straight back. */
let scroll: ScrollToOptions = {};

/** A crate track's display data (everything that does not change when a flag is toggled). */
export interface Row {
  path: string;
  name: string;
  values: Record<string, CategoryValue>;
  /** Values per category, aligned with the table's `categories`. */
  cells: string[][];
  missing: boolean;
}

/** A row as the table shows it: joined with its crate track and pin state. */
export interface ShownTrack {
  row: Row;
  t: CrateTrack;
  pinned: boolean;
}

/**
 * A crate's track table: click a row to play or stop it; favorite, pin and loop per track; sortable title and category
 * columns; the column picker. The page decides which rows are shown and in what order (search, filters, sort).
 * ponytail: every row is rendered. 3000 tracks open in ~0.7 s and re-sort in ~0.3 s (dev build), mostly the browser's
 * table layout; content-visibility can't help table rows. Virtual scrolling (or grid rows) if crates get that big.
 */
@Component({
  selector: 'ekho-crate-table',
  imports: [CdkContextMenuTrigger, CdkMenu, CdkMenuItem, CdkMenuTrigger, EqBars, KeyClick],
  template: `
    @let c = crate();
    <table class="tracks">
      <thead>
        <tr>
          <th class="narrow"></th>
          <th class="narrow" title="Favorite"><span aria-hidden="true" class="icon">star</span></th>
          <th class="narrow" title="Pinned"><span aria-hidden="true" class="icon">push_pin</span></th>
          <th class="sortable" [attr.aria-sort]="ariaSort(null)">
            <button class="th" type="button" (click)="sortBy(null)">
              Title<span aria-hidden="true" class="icon caret" [class.on]="sort().by === null">{{ caret(null) }}</span>
            </button>
          </th>
          @for (cat of categories(); track cat.id) {
            <th class="sortable" [attr.aria-sort]="ariaSort(cat.id)">
              <button class="th" type="button" (click)="sortBy(cat.id)">
                <span class="dot" [style.background]="cat.color"></span>{{ cat.name
                }}<span aria-hidden="true" class="icon caret" [class.on]="sort().by === cat.id">{{ caret(cat.id) }}</span>
              </button>
            </th>
          }
          <th class="narrow">
            <button
              class="icon-btn"
              type="button"
              [class.active]="c.loopAll"
              [attr.aria-pressed]="c.loopAll"
              [title]="
                c.loopAll
                  ? 'Loop all is on: every track loops, and new tracks will too. Click to turn off.'
                  : 'Loop all is off: click to loop every track, including tracks added later.'
              "
              (click)="toggleLoopAll()"
            >
              <span aria-hidden="true" class="icon">repeat</span>
            </button>
          </th>
          <th class="narrow">
            <button class="icon-btn" type="button" title="Choose columns" [cdkMenuTriggerFor]="columnsMenu">
              <span aria-hidden="true" class="icon">view_column</span>
            </button>
            <ng-template #columnsMenu>
              <!-- Plain buttons, not cdkMenuItem, so the menu stays open while several are toggled. -->
              <div class="menu" cdkMenu aria-label="Columns">
                <div class="menu-title">Show categories</div>
                @for (cat of store.data().categories; track cat.id) {
                  <button
                    class="menu-item"
                    type="button"
                    role="menuitemcheckbox"
                    [attr.aria-checked]="isColumn(cat.id)"
                    (click)="toggleColumn(cat.id)"
                  >
                    <span aria-hidden="true" class="icon">{{ isColumn(cat.id) ? 'check_box' : 'check_box_outline_blank' }}</span>
                    <span class="dot" [style.background]="cat.color"></span>{{ cat.name }}
                  </button>
                } @empty {
                  <div class="menu-title faint">No categories yet</div>
                }
                <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="manageCategories()">
                  <span aria-hidden="true" class="icon">sell</span>Manage categories
                </button>
              </div>
            </ng-template>
          </th>
        </tr>
      </thead>
      <tbody>
        @for (s of shown(); track s.t.id) {
          <tr
            ekhoKeyClick
            [cdkContextMenuTriggerFor]="menu"
            [attr.data-reveal]="s.t.id"
            [class.playing]="player.isCurrent(s.t.id)"
            [class.missing]="s.row.missing"
            [attr.title]="s.row.missing ? 'Missing from the library: ' + s.row.path : null"
            (click)="player.toggleTrack(c.id, s.t.id)"
          >
            <td class="state">
              @if (player.isCurrent(s.t.id)) {
                <ekho-eq-bars [playing]="player.playing()" />
              } @else {
                <span aria-hidden="true" class="icon filled">{{ s.row.missing ? 'error' : 'play_arrow' }}</span>
              }
            </td>
            <td (click)="$event.stopPropagation()">
              <button
                class="icon-btn fav"
                type="button"
                [class.active]="s.t.favorite"
                [attr.aria-pressed]="s.t.favorite"
                [title]="s.t.favorite ? 'Unfavorite' : 'Favorite'"
                (click)="store.patchCrateTrack(c.id, s.t.id, { favorite: !s.t.favorite })"
              >
                <span aria-hidden="true" class="icon" [class.filled]="s.t.favorite">star</span>
              </button>
            </td>
            <td (click)="$event.stopPropagation()">
              <button
                class="icon-btn"
                type="button"
                [class.active]="s.pinned"
                [attr.aria-pressed]="s.pinned"
                [title]="s.pinned ? 'Unpin' : 'Pin'"
                (click)="store.toggleCratePin(c.id, s.t.id)"
              >
                <span aria-hidden="true" class="icon" [class.filled]="s.pinned">push_pin</span>
              </button>
            </td>
            <td class="title" [attr.title]="s.row.missing ? null : s.row.path">
              <span>{{ s.row.name }}</span>
            </td>
            @for (cat of categories(); track cat.id; let i = $index) {
              <td>
                <div class="chips">
                  @for (v of s.row.cells[i]; track $index) {
                    <span class="chip" [style.--c]="cat.color">{{ v }}</span>
                  }
                </div>
              </td>
            }
            <td (click)="$event.stopPropagation()">
              <button
                class="icon-btn"
                type="button"
                [class.active]="s.t.loop"
                [attr.aria-pressed]="s.t.loop"
                [title]="s.t.loop ? 'Loop: on' : 'Loop: off (plays once)'"
                (click)="store.patchCrateTrack(c.id, s.t.id, { loop: !s.t.loop })"
              >
                <span aria-hidden="true" class="icon">repeat</span>
              </button>
            </td>
            <td (click)="$event.stopPropagation()">
              <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu">
                <span aria-hidden="true" class="icon">more_vert</span>
              </button>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="edit(s.t.id)">
                    <span aria-hidden="true" class="icon">edit</span>Edit details
                  </button>
                  @if (!s.row.missing) {
                    <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="reveal.inLibrary(s.row.path)">
                      <span aria-hidden="true" class="icon">library_music</span>Show in library
                    </button>
                  }
                  <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="remove(s.row.path)">
                    <span aria-hidden="true" class="icon">playlist_remove</span>Remove from crate
                  </button>
                </div>
              </ng-template>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    /* Scrolls in its own box (both ways), so the page above it stays put. */
    :host {
      display: block;
      flex: 1;
      min-width: 0;
      max-height: 100%;
      overflow: auto;
      border-radius: var(--radius);
      background: var(--bg-2);
    }
    .tracks {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
    }
    thead {
      position: sticky;
      top: 0;
      z-index: 1;
    }
    th {
      height: 36px;
      padding: 0 8px;
      background: var(--bg-tray); // a step above the rows: the header needs no rule under it
      color: var(--text-dim);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-align: left;
      text-transform: uppercase;
      white-space: nowrap;
      &.narrow {
        width: 1px;
        padding: 0 2px;
        text-align: center;
        .icon {
          font-size: 16px;
          vertical-align: middle;
        }
      }
      &.sortable:hover {
        color: var(--text);
      }
    }
    /* The sort control: a real button (keyboard), looking like the plain header text it replaced. */
    .th {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      cursor: pointer;
    }
    .menu-title {
      padding: 6px 12px 4px;
      color: var(--text-faint);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      &.faint {
        text-transform: none;
        letter-spacing: normal;
        font-size: 12.5px;
      }
    }
    .caret {
      font-size: 16px;
      color: var(--text-faint);
      &.on {
        color: var(--accent);
      }
    }
    td {
      height: 40px;
      padding: 0 8px;
      border-bottom: 1px solid var(--line);
    }
    td:has(> .icon-btn) {
      padding: 0 2px;
    }
    tbody tr {
      cursor: pointer;
      &:last-child td {
        border-bottom: 0;
      }
      &:hover td {
        background: var(--bg-tray);
      }
      &.playing td {
        background: color-mix(in srgb, var(--accent) 9%, var(--bg-2));
      }
      &.playing .title,
      &.playing .state {
        color: var(--accent);
      }
      // The half-strength red border of every missing track; the focus ring (also an outline) wins while focused.
      &.missing:not(:focus-visible) {
        outline: 1px solid color-mix(in srgb, var(--danger) 50%, transparent);
        outline-offset: -1px;
      }
      &.missing {
        cursor: not-allowed;
        // Faded contents like every missing track: the cells' contents only, so the separator line stays.
        > td > * {
          opacity: 0.5;
        }
        .title {
          text-decoration: line-through;
        }
        .state {
          color: var(--danger);
        }
      }
    }
    .state {
      width: 32px;
      padding: 0 4px 0 12px;
      color: var(--text-faint);
      ekho-eq-bars {
        font-size: 16px; /* whole 4px bars: (16px - 2 gaps of 2px) / 3 */
      }
      .icon {
        font-size: 18px;
        vertical-align: middle;
      }
    }
    .title {
      max-width: 340px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px 0;
    }
    .icon-btn {
      width: 30px;
      height: 30px;
    }
  `,
})
export class CrateTable {
  readonly crate = input.required<Crate>();
  /** The rows to show, in order. */
  readonly shown = input.required<ShownTrack[]>();
  /** The crate's column categories, in the categories' order (what `Row.cells` is aligned with). */
  readonly categories = input.required<Category[]>();
  readonly sort = model.required<Sort>();
  /** A category column was hidden: it can't stay the sort key or keep filtering invisibly. */
  readonly columnHidden = output<string>();

  protected readonly store = inject(DataStore);
  protected readonly player = inject(CratePlayer);
  private readonly router = inject(Router);
  protected readonly reveal = inject(Reveal);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // The table renders after the navigation to its crate has finished: did that one come from the details or categories page?
    const from = this.router.lastSuccessfulNavigation()?.previousNavigation?.finalUrl?.toString() ?? '';
    // A "Where is that?" reveal does its own scrolling.
    const revealing = !!this.reveal.target();
    afterNextRender(() => {
      if (!revealing && (from.startsWith(`/crates/${this.crate().id}/tracks/`) || from === `/categories?crate=${this.crate().id}`))
        this.host.scrollTo(scroll);
    });
  }

  protected sortBy(by: string | null): void {
    this.sort.set(nextSort(this.sort(), by));
  }

  protected caret(by: string | null): string {
    const s = this.sort();
    return s.by !== by ? 'unfold_more' : s.desc ? 'arrow_downward' : 'arrow_upward';
  }

  protected ariaSort(by: string | null): string {
    const s = this.sort();
    return s.by !== by ? 'none' : s.desc ? 'descending' : 'ascending';
  }

  /** Flips the crate's loop-all switch: every track follows, and so do tracks added later. A playing track picks it up live. */
  protected toggleLoopAll(): void {
    const loop = !this.crate().loopAll;
    this.store.updateCrate(this.crate().id, (c) => ({ ...c, loopAll: loop, tracks: c.tracks.map((t) => ({ ...t, loop })) }));
  }

  protected isColumn(catId: string): boolean {
    return this.crate().columns.includes(catId);
  }

  protected toggleColumn(catId: string): void {
    const hiding = this.isColumn(catId);
    this.store.updateCrate(this.crate().id, (c) => ({
      ...c,
      columns: hiding ? c.columns.filter((id) => id !== catId) : [...c.columns, catId],
    }));
    if (hiding) this.columnHidden.emit(catId);
  }

  protected remove(path: string): void {
    this.store.removeFromCrate(this.crate().id, new Set([path]));
  }

  /** Also for the page (a pin's "Edit details"), so the table's scroll is saved. */
  edit(trackId: string): void {
    scroll = { left: this.host.scrollLeft, top: this.host.scrollTop };
    void this.router.navigate(['/crates', this.crate().id, 'tracks', trackId]);
  }

  /** Also for the page's button, so the table's scroll is saved. */
  manageCategories(): void {
    scroll = { left: this.host.scrollLeft, top: this.host.scrollTop };
    void this.router.navigate(['/categories'], { queryParams: { crate: this.crate().id } });
  }
}
