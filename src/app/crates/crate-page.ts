import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { CategoryValue, Crate, CrateTrack } from '../../../shared/data';
import { BrowserTabs } from '../browser/browser-tabs';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { trackName } from '../core/media';
import { PluralPipe } from '../core/plural';
import { sameList } from '../core/same-list';
import { LibraryStore } from '../library/library-store';
import { EqBars } from '../player/eq-bars';
import { EMPTY, countValues, filterItems, isUsed, nextSort, sortItems, toggleValue, valuesOf, type Filters, type Sort } from './crate-filter';
import { CrateFilterPanel } from './crate-filter-panel';
import { CratePlayer } from './crate-player';

/** A crate track's display data (everything that does not change when a flag is toggled). */
interface Row {
  path: string;
  name: string;
  values: Record<string, CategoryValue>;
  /** Values per category, aligned with `categories()`. */
  cells: string[][];
  missing: boolean;
}

/** How a crate is being looked at: search, filters, toggles and sort. */
interface View {
  search: string;
  filters: Filters;
  favOnly: boolean;
  pinOnly: boolean;
  filterOpen: boolean;
  sort: Sort;
}
const DEFAULT_VIEW: View = { search: '', filters: {}, favOnly: false, pinOnly: false, filterOpen: false, sort: { by: null, desc: false } };
// ponytail: kept per crate while the app runs (survives Edit details and back); not saved to disk.
const VIEWS = new Map<string, View>();

@Component({
  selector: 'echo-crate-page',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, RouterLink, PluralPipe, KeyClick, EqBars, CrateFilterPanel],
  template: `
    @if (crate(); as c) {
      <div class="page">
        <div class="head">
          <button class="icon-btn" type="button" title="All crates" routerLink="/crates"><span aria-hidden="true" class="icon">arrow_back</span></button>
          <h1>
            {{ c.name }}
            <button class="icon-btn" type="button" title="Rename" (click)="rename()"><span aria-hidden="true" class="icon">edit</span></button>
          </h1>
          <span class="sub">{{ c.tracks.length | plural: 'track' }}</span>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="manageCategories()"><span aria-hidden="true" class="icon">sell</span>Manage categories</button>
        </div>
        <div class="toolbar">
          <button class="btn" type="button" [disabled]="player.crateId() !== c.id" (click)="player.stop()"><span aria-hidden="true" class="icon">stop</span>Stop</button>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="addTracks()"><span aria-hidden="true" class="icon">add</span>Add tracks</button>
          <button class="btn danger" type="button" (click)="remove()"><span aria-hidden="true" class="icon">delete</span>Delete</button>
        </div>

        @if (c.tracks.length === 0) {
          <div class="empty-state">
            <span aria-hidden="true" class="icon">library_music</span>
            <p>This crate is empty. Add tracks from your library.</p>
            <button class="btn primary" type="button" (click)="addTracks()"><span aria-hidden="true" class="icon">add</span>Add tracks</button>
          </div>
        } @else {
          @if (pinChips().length) {
            <div class="pins" aria-label="Pinned tracks">
              <span aria-hidden="true" class="icon pin-ic filled" title="Pinned">push_pin</span>
              @for (p of pinChips(); track p.id) {
                <div class="pin" role="button" echoKeyClick [class.playing]="player.isCurrent(p.id)" [class.missing]="p.missing" [title]="p.path" (click)="player.toggleTrack(c.id, p.id)">
                  @if (player.isCurrent(p.id)) {
                    <echo-eq-bars [playing]="player.playing()" />
                  }
                  <span class="name">{{ p.name }}</span>
                  <button class="x" type="button" title="Unpin" (click)="$event.stopPropagation(); togglePin(p.id)"><span aria-hidden="true" class="icon">close</span></button>
                </div>
              }
            </div>
          }

          <div class="searchbar">
            <span aria-hidden="true" class="icon dim">search</span>
            <input class="input search" type="search" placeholder="Search tracks" [value]="view().search" #searchBox (input)="setView({ search: searchBox.value })" />
            <button class="btn" type="button" [class.on]="view().favOnly" [attr.aria-pressed]="view().favOnly" (click)="setView({ favOnly: !view().favOnly })">
              <span aria-hidden="true" class="icon" [class.filled]="view().favOnly">star</span>Favorites only<span class="badge">{{ favCount() }}</span>
            </button>
            <button class="btn" type="button" [class.on]="view().pinOnly" [attr.aria-pressed]="view().pinOnly" (click)="setView({ pinOnly: !view().pinOnly })">
              <span aria-hidden="true" class="icon" [class.filled]="view().pinOnly">push_pin</span>Pinned only<span class="badge">{{ c.pins.length }}</span>
            </button>
            @if (usedCats().length) {
              <button class="btn" type="button" [class.on]="view().filterOpen" (click)="setView({ filterOpen: !view().filterOpen })">
                <span aria-hidden="true" class="icon">filter_list</span>Filters
                @if (activeChips().length) {
                  <span class="badge">{{ activeChips().length }}</span>
                }
              </button>
            }
          </div>
          @if (activeChips().length) {
            <div class="active-filters">
              @for (a of activeChips(); track a.key) {
                <button class="chip removable" type="button" [style.--c]="a.color" (click)="removeActive(a.catId, a.value)">
                  {{ a.label }}<span aria-hidden="true" class="icon">close</span>
                </button>
              }
              <button class="btn small" type="button" (click)="setView({ filters: {} })">Clear all</button>
            </div>
          }

          <div class="body">
            @if (view().filterOpen && usedCats().length) {
              <echo-crate-filter-panel [facets]="facets()" [filters]="view().filters" (filtersChange)="setView({ filters: $event })" (closed)="setView({ filterOpen: false })" />
            }
            @if (shown().length === 0) {
              <div class="empty-state grow">
                <span aria-hidden="true" class="icon">search_off</span>
                <p>No tracks match.</p>
                <button class="btn" type="button" (click)="clearAll()">Clear search and filters</button>
              </div>
            } @else {
              <div class="table-wrap">
                <table class="tracks">
                  <thead>
                    <tr>
                      <th class="narrow"></th>
                      <th class="narrow" title="Favorite"><span aria-hidden="true" class="icon">star</span></th>
                      <th class="narrow" title="Pinned"><span aria-hidden="true" class="icon">push_pin</span></th>
                      <th class="sortable" [attr.aria-sort]="ariaSort(null)">
                        <button class="th" type="button" (click)="sortBy(null)">Title<span aria-hidden="true" class="icon caret" [class.on]="view().sort.by === null">{{ caret(null) }}</span></button>
                      </th>
                      @for (cat of categories(); track cat.id) {
                        <th class="sortable" [attr.aria-sort]="ariaSort(cat.id)">
                          <button class="th" type="button" (click)="sortBy(cat.id)"><span class="dot" [style.background]="cat.color"></span>{{ cat.name }}<span aria-hidden="true" class="icon caret" [class.on]="view().sort.by === cat.id">{{ caret(cat.id) }}</span></button>
                        </th>
                      }
                      <th class="narrow">
                        <button class="icon-btn" type="button" [class.active]="allLoop()" [attr.aria-pressed]="allLoop()" [title]="allLoop() ? 'Loop all is on: every track loops, and new tracks will too. Click to turn off.' : 'Loop all is off: click to loop every track, including tracks added later.'" (click)="toggleLoopAll()">
                          <span aria-hidden="true" class="icon">repeat</span>
                        </button>
                      </th>
                      <th class="narrow">
                        <button class="icon-btn" type="button" title="Choose columns" [cdkMenuTriggerFor]="columnsMenu"><span aria-hidden="true" class="icon">view_column</span></button>
                        <ng-template #columnsMenu>
                          <!-- Plain buttons, not cdkMenuItem, so the menu stays open while several are toggled. -->
                          <div class="menu" cdkMenu aria-label="Columns">
                            <div class="menu-title">Show categories</div>
                            @for (cat of allCategories(); track cat.id) {
                              <button class="menu-item" type="button" role="menuitemcheckbox" [attr.aria-checked]="isColumn(cat.id)" (click)="toggleColumn(cat.id)">
                                <span aria-hidden="true" class="icon">{{ isColumn(cat.id) ? 'check_box' : 'check_box_outline_blank' }}</span>
                                <span class="dot" [style.background]="cat.color"></span>{{ cat.name }}
                              </button>
                            } @empty {
                              <div class="menu-title faint">No categories yet</div>
                            }
                            <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="manageCategories()"><span aria-hidden="true" class="icon">sell</span>Manage categories</button>
                          </div>
                        </ng-template>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (s of shown(); track s.t.id) {
                      <tr echoKeyClick [class.playing]="player.isCurrent(s.t.id)" [class.missing]="s.row.missing" [title]="s.row.missing ? 'Missing from the library' : ''" (click)="player.toggleTrack(c.id, s.t.id)">
                        <td class="state">
                          @if (player.isCurrent(s.t.id)) {
                            <echo-eq-bars [playing]="player.playing()" />
                          } @else {
                            <span aria-hidden="true" class="icon filled">{{ s.row.missing ? 'block' : 'play_arrow' }}</span>
                          }
                        </td>
                        <td (click)="$event.stopPropagation()">
                          <button class="icon-btn fav" type="button" [class.active]="s.t.favorite" [attr.aria-pressed]="s.t.favorite" [title]="s.t.favorite ? 'Unfavorite' : 'Favorite'" (click)="patch(s.t.id, { favorite: !s.t.favorite })">
                            <span aria-hidden="true" class="icon" [class.filled]="s.t.favorite">star</span>
                          </button>
                        </td>
                        <td (click)="$event.stopPropagation()">
                          <button class="icon-btn" type="button" [class.active]="s.pinned" [attr.aria-pressed]="s.pinned" [title]="s.pinned ? 'Unpin' : 'Pin'" (click)="togglePin(s.t.id)">
                            <span aria-hidden="true" class="icon" [class.filled]="s.pinned">push_pin</span>
                          </button>
                        </td>
                        <td class="title" [title]="s.row.path">{{ s.row.name }}</td>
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
                          <button class="icon-btn" type="button" [class.active]="s.t.loop" [attr.aria-pressed]="s.t.loop" [title]="s.t.loop ? 'Loop: on' : 'Loop: off (plays once)'" (click)="patch(s.t.id, { loop: !s.t.loop })">
                            <span aria-hidden="true" class="icon">repeat</span>
                          </button>
                        </td>
                        <td (click)="$event.stopPropagation()">
                          <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu"><span aria-hidden="true" class="icon">more_vert</span></button>
                          <ng-template #menu>
                            <div class="menu" cdkMenu>
                              <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="edit(s.t.id)"><span aria-hidden="true" class="icon">edit</span>Edit details</button>
                              <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="removeTrack(s.t.id)"><span aria-hidden="true" class="icon">playlist_remove</span>Remove from crate</button>
                            </div>
                          </ng-template>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }
      </div>
    } @else {
      <div class="page">
        <div class="empty-state">
          <span aria-hidden="true" class="icon">search_off</span>
          <p>Crate not found.</p>
          <a class="btn" routerLink="/crates">Back to crates</a>
        </div>
      </div>
    }
  `,
  styles: `
    /* The page fills the window and doesn't scroll; the table scrolls in its own box (both ways), so everything
       above it stays put and nothing gets cut off when the table is wider than the window. */
    :host {
      display: block;
      height: 100%;
    }
    .page {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .head,
    .toolbar,
    .pins,
    .searchbar,
    .active-filters {
      flex: none;
    }
    .dim {
      color: var(--text-dim);
    }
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
      margin-bottom: 16px;
    }
    /* ".active-filters", not ".active": that would also match every active .icon-btn in the table */
    .toolbar,
    .searchbar,
    .active-filters {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 14px;
    }
    .search {
      flex: 1;
      max-width: 420px;
    }
    .btn.on {
      border-color: var(--yellow);
      color: var(--yellow);
    }
    .btn.small {
      height: 24px;
      padding: 0 10px;
      font-size: 12px;
    }
    .chip.removable {
      cursor: pointer;
      font-family: inherit;
      .icon {
        font-size: 14px;
      }
    }
    .pins {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 14px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg-1);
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
    .body {
      display: flex;
      flex: 1;
      align-items: flex-start;
      gap: 16px;
      min-height: 200px; /* a very short window scrolls the page instead of squashing the table */
    }
    .table-wrap {
      flex: 1;
      min-width: 0;
      max-height: 100%;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg-1);
    }
    .grow {
      flex: 1;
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
      border-bottom: 1px solid var(--border);
      background: var(--bg-2);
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
    .dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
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
        color: var(--yellow);
      }
    }
    td {
      height: 40px;
      padding: 0 8px;
      border-bottom: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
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
        background: var(--bg-2);
      }
      &.playing td {
        background: color-mix(in srgb, var(--yellow) 9%, var(--bg-1));
      }
      &.playing .title,
      &.playing .state {
        color: var(--yellow);
      }
      &.missing {
        cursor: not-allowed;
        .title,
        .chips {
          opacity: 0.45;
        }
        .title {
          text-decoration: line-through;
        }
      }
    }
    .state {
      width: 32px;
      padding: 0 4px 0 12px;
      color: var(--text-faint);
      echo-eq-bars {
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
    .icon-btn.fav.active {
      color: var(--gold);
    }
  `,
})
export class CratePage {
  /** Route param. */
  readonly id = input.required<string>();

  protected readonly store = inject(DataStore);
  protected readonly player = inject(CratePlayer);
  private readonly library = inject(LibraryStore);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);
  private readonly tabs = inject(BrowserTabs);

  protected readonly crate = computed(() => this.store.data().crates.find((c) => c.id === this.id()));
  protected readonly view = linkedSignal(() => VIEWS.get(this.id()) ?? DEFAULT_VIEW);

  // Rows, facets, filtering and sorting depend on paths, track values and categories only: a flag (favorite,
  // pin, loop) or volume edit changes `crate` but none of these, so only the cheap join in `shown` re-runs.
  private readonly paths = computed(() => (this.crate()?.tracks ?? []).map((t) => t.path), { equal: sameList });
  private readonly tracks = computed(() => this.store.data().tracks);
  /** Every category (for the column picker). */
  protected readonly allCategories = computed(() => this.store.data().categories);
  private readonly columnIds = computed(() => this.crate()?.columns ?? [], { equal: sameList });
  /** The categories this crate shows as columns; only these are filterable. */
  protected readonly categories = computed(
    () => {
      const ids = new Set(this.columnIds());
      return this.allCategories().filter((c) => ids.has(c.id));
    },
    { equal: (a, b) => a.length === b.length && a.every((c, i) => c === b[i]) },
  );
  protected readonly allLoop = computed(() => this.crate()?.loopAll ?? false);

  private readonly rows = computed<Row[]>(() => {
    const tracks = this.tracks();
    const categories = this.categories();
    return this.paths().map((path) => {
      const values = tracks[path]?.values ?? {};
      return { path, name: trackName(path), values, cells: categories.map((c) => valuesOf(values[c.id])), missing: this.library.isMissing(path) };
    });
  });

  protected readonly usedCats = computed(() => this.categories().filter((c) => isUsed(this.rows(), c)));
  protected readonly facets = computed(() => this.usedCats().map((cat) => ({ cat, counts: countValues(this.rows(), cat) })));
  private readonly sorted = computed(() => sortItems(filterItems(this.rows(), this.usedCats(), this.view().search, this.view().filters), this.view().sort));
  private readonly pinned = computed(() => new Set(this.crate()?.pins));
  /** The matching rows joined with their crate tracks (a crate holds each path once), then the favorite/pinned toggles. */
  protected readonly shown = computed(() => {
    const byPath = new Map((this.crate()?.tracks ?? []).map((t) => [t.path, t]));
    const pinned = this.pinned();
    const { favOnly, pinOnly } = this.view();
    return this.sorted()
      .map((row) => ({ row, t: byPath.get(row.path)!, pinned: pinned.has(byPath.get(row.path)!.id) }))
      .filter((s) => (!favOnly || s.t.favorite) && (!pinOnly || s.pinned));
  });
  protected readonly favCount = computed(() => (this.crate()?.tracks ?? []).filter((t) => t.favorite).length);
  protected readonly pinChips = computed(() => {
    const c = this.crate();
    const byId = new Map((c?.tracks ?? []).map((t) => [t.id, t]));
    return (c?.pins ?? []).flatMap((id) => {
      const t = byId.get(id);
      return t ? [{ id, path: t.path, name: trackName(t.path), missing: this.library.isMissing(t.path) }] : [];
    });
  });
  /** Only filters of the shown categories: a deleted or unused category's leftover filter neither filters nor counts. */
  protected readonly activeChips = computed(() =>
    this.usedCats().flatMap((c) => {
      const f = this.view().filters[c.id];
      const vals = Array.isArray(f) ? f : f?.trim() ? [f.trim()] : [];
      return vals.map((value) => ({ key: c.id + '|' + value, catId: c.id, value, color: c.color, label: `${c.name}: ${value === EMPTY ? '(empty)' : value}` }));
    }),
  );

  // --- view
  protected setView(p: Partial<View>): void {
    const v = { ...this.view(), ...p };
    VIEWS.set(this.id(), v);
    this.view.set(v);
  }
  protected removeActive(catId: string, value: string): void {
    const all = this.view().filters;
    this.setView({ filters: typeof all[catId] === 'string' ? { ...all, [catId]: '' } : toggleValue(all, catId, value) });
  }
  protected clearAll(): void {
    this.setView({ search: '', filters: {}, favOnly: false, pinOnly: false });
  }
  protected sortBy(by: string | null): void {
    this.setView({ sort: nextSort(this.view().sort, by) });
  }
  protected caret(by: string | null): string {
    const s = this.view().sort;
    return s.by !== by ? 'unfold_more' : s.desc ? 'arrow_downward' : 'arrow_upward';
  }
  protected ariaSort(by: string | null): string {
    const s = this.view().sort;
    return s.by !== by ? 'none' : s.desc ? 'descending' : 'ascending';
  }

  // --- edits
  private updateCrate(fn: (c: Crate) => Crate): void {
    this.store.updateCrate(this.id(), fn);
  }
  protected patch(trackId: string, p: Partial<CrateTrack>): void {
    this.updateCrate((c) => ({ ...c, tracks: c.tracks.map((t) => (t.id === trackId ? { ...t, ...p } : t)) }));
  }
  /** Flips the crate's loop-all switch: every track follows, and so do tracks added later. A playing track picks it up live. */
  protected toggleLoopAll(): void {
    const loop = !this.allLoop();
    this.updateCrate((c) => ({ ...c, loopAll: loop, tracks: c.tracks.map((t) => ({ ...t, loop })) }));
  }
  protected isColumn(catId: string): boolean {
    return this.columnIds().includes(catId);
  }
  protected toggleColumn(catId: string): void {
    const hiding = this.isColumn(catId);
    this.updateCrate((c) => {
      return { ...c, columns: hiding ? c.columns.filter((id) => id !== catId) : [...c.columns, catId] };
    });
    // A hidden column can't stay the sort key or keep filtering invisibly.
    if (hiding) {
      const { sort, filters } = this.view();
      const { [catId]: _dropped, ...rest } = filters;
      this.setView({ filters: rest, sort: sort.by === catId ? { by: null, desc: false } : sort });
    }
  }
  protected togglePin(trackId: string): void {
    this.updateCrate((c) => ({ ...c, pins: c.pins.includes(trackId) ? c.pins.filter((p) => p !== trackId) : [...c.pins, trackId] }));
  }
  protected removeTrack(trackId: string): void {
    this.updateCrate((c) => ({ ...c, tracks: c.tracks.filter((t) => t.id !== trackId), pins: c.pins.filter((p) => p !== trackId) }));
  }

  protected async rename(): Promise<void> {
    const name = await this.dialogs.promptRename('crate', this.crate()?.name);
    if (name) this.updateCrate((c) => ({ ...c, name }));
  }

  protected async remove(): Promise<void> {
    const c = this.crate();
    if (!c || !(await this.dialogs.confirmDelete('crate', c.name))) return;
    void this.router.navigate(['/crates']);
    this.store.deleteCrate(c.id);
  }

  // --- navigation
  protected addTracks(): void {
    this.tabs.showHome();
    void this.router.navigate(['/library'], { queryParams: { addTo: 'crate:' + this.id() } });
  }
  protected manageCategories(): void {
    void this.router.navigate(['/categories'], { queryParams: { crate: this.id() } });
  }
  protected edit(trackId: string): void {
    void this.router.navigate(['/crates', this.id(), 'tracks', trackId]);
  }
}
