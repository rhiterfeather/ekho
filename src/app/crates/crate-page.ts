import { Component, computed, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';
import { CollectionActions } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { trackName } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reveal } from '../core/reveal';
import { sameList } from '../core/same-list';
import { LibraryStore } from '../library/library-store';
import {
  EMPTY,
  countValues,
  dropStale,
  filterItems,
  isUsed,
  sortItems,
  toggleValue,
  valuesOf,
  type Filters,
  type Sort,
} from './crate-filter';
import { CrateFilterPanel } from './crate-filter-panel';
import { CratePins } from './crate-pins';
import { CratePlayer } from './crate-player';
import { CrateTable, type Row } from './crate-table';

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

/** One crate: pinned tracks, search, filters and its track table (crate-table.ts). */
@Component({
  selector: 'ekho-crate-page',
  imports: [RouterLink, PluralPipe, CrateFilterPanel, CratePins, CrateTable],
  template: `
    @if (crate(); as c) {
      <div class="page">
        <div class="head">
          <button class="icon-btn" type="button" title="All crates" routerLink="/crates">
            <span aria-hidden="true" class="icon">arrow_back</span>
          </button>
          <h1>
            {{ c.name }}
            <button class="icon-btn" type="button" title="Rename" (click)="actions.rename('crates', c)">
              <span aria-hidden="true" class="icon">edit</span>
            </button>
          </h1>
          <span class="sub">{{ c.tracks.length | plural: 'track' }}</span>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="manageCategories()">
            <span aria-hidden="true" class="icon">sell</span>Manage categories
          </button>
        </div>
        <div class="toolbar">
          <button
            class="btn"
            type="button"
            [class.primary]="player.crateId() === c.id"
            [disabled]="player.crateId() !== c.id"
            (click)="player.stop()"
          >
            <span aria-hidden="true" class="icon">stop</span>Stop
          </button>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="addTracks()"><span aria-hidden="true" class="icon">add</span>Add tracks</button>
          <button class="btn danger" type="button" (click)="actions.remove('crates', c, true)">
            <span aria-hidden="true" class="icon">delete</span>Delete
          </button>
        </div>

        @if (c.tracks.length === 0) {
          <div class="empty-state">
            <span aria-hidden="true" class="icon">library_music</span>
            <p>This crate is empty. Add tracks from your library.</p>
            <button class="btn primary" type="button" (click)="addTracks()">
              <span aria-hidden="true" class="icon">add</span>Add tracks
            </button>
          </div>
        } @else {
          <ekho-crate-pins [crate]="c" />

          <div class="searchbar">
            <span aria-hidden="true" class="icon dim">search</span>
            <input
              class="input search"
              type="search"
              placeholder="Search tracks"
              aria-label="Search tracks"
              [value]="view().search"
              #searchBox
              (input)="setView({ search: searchBox.value })"
            />
            @if (usedCats().length) {
              <button
                class="btn"
                type="button"
                [class.on]="view().filterOpen"
                [attr.aria-expanded]="view().filterOpen"
                (click)="setView({ filterOpen: !view().filterOpen })"
              >
                <span aria-hidden="true" class="icon">filter_list</span>Filters
                @if (activeChips().length) {
                  <span class="badge">{{ activeChips().length }}</span>
                }
              </button>
            }
            <button
              class="btn"
              type="button"
              [class.on]="view().favOnly"
              [attr.aria-pressed]="view().favOnly"
              (click)="setView({ favOnly: !view().favOnly })"
            >
              <span aria-hidden="true" class="icon" [class.filled]="view().favOnly">star</span>Favorites only<span class="badge">{{
                favCount()
              }}</span>
            </button>
            <button
              class="btn"
              type="button"
              [class.on]="view().pinOnly"
              [attr.aria-pressed]="view().pinOnly"
              (click)="setView({ pinOnly: !view().pinOnly })"
            >
              <span aria-hidden="true" class="icon" [class.filled]="view().pinOnly">push_pin</span>Pinned only<span class="badge">{{
                c.pins.length
              }}</span>
            </button>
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
              <ekho-crate-filter-panel
                [facets]="facets()"
                [filters]="view().filters"
                (filtersChange)="setView({ filters: $event })"
                (closed)="setView({ filterOpen: false })"
              />
            }
            @if (shown().length === 0) {
              <div class="empty-state grow">
                <span aria-hidden="true" class="icon">search_off</span>
                <p>No tracks match.</p>
                <button class="btn" type="button" (click)="clearAll()">Clear search and filters</button>
              </div>
            } @else {
              <ekho-crate-table
                [crate]="c"
                [shown]="shown()"
                [categories]="categories()"
                [sort]="view().sort"
                (sortChange)="setView({ sort: $event })"
                (columnHidden)="dropColumn($event)"
              />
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
    /* ".active-filters", not ".active": that would also match every active .icon-btn */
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
    .body {
      display: flex;
      flex: 1;
      align-items: flex-start;
      gap: 16px;
      min-height: 200px; /* a very short window scrolls the page instead of squashing the table */
    }
    .grow {
      flex: 1;
    }
  `,
})
export class CratePage {
  /** Route param. */
  readonly id = input.required<string>();

  protected readonly store = inject(DataStore);
  protected readonly player = inject(CratePlayer);
  private readonly library = inject(LibraryStore);
  protected readonly actions = inject(CollectionActions);
  private readonly router = inject(Router);
  private readonly tabs = inject(BrowserTabs);
  private readonly reveal = inject(Reveal);

  protected readonly crate = computed(() => this.store.data().crates.find((c) => c.id === this.id()));
  protected readonly view = linkedSignal(() => VIEWS.get(this.id()) ?? DEFAULT_VIEW);

  // Rows, facets, filtering and sorting depend on paths, track values and categories only: a flag (favorite,
  // pin, loop) or volume edit changes `crate` but none of these, so only the cheap join in `shown` re-runs.
  private readonly paths = computed(() => (this.crate()?.tracks ?? []).map((t) => t.path), { equal: sameList });
  private readonly tracks = computed(() => this.store.data().tracks);
  private readonly columnIds = computed(() => this.crate()?.columns ?? [], { equal: sameList });
  /** The categories this crate shows as columns; only these are filterable. */
  protected readonly categories = computed(
    () => {
      const ids = new Set(this.columnIds());
      return this.store.data().categories.filter((c) => ids.has(c.id));
    },
    { equal: (a, b) => a.length === b.length && a.every((c, i) => c === b[i]) },
  );

  private readonly rows = computed<Row[]>(() => {
    const tracks = this.tracks();
    const categories = this.categories();
    return this.paths().map((path) => {
      const values = tracks[path]?.values ?? {};
      return {
        path,
        name: trackName(path),
        values,
        cells: categories.map((c) => valuesOf(values[c.id])),
        missing: this.library.isMissing(path),
      };
    });
  });

  protected readonly usedCats = computed(() => this.categories().filter((c) => isUsed(this.rows(), c)));
  protected readonly facets = computed(() => this.usedCats().map((cat) => ({ cat, counts: countValues(this.rows(), cat) })));
  private readonly filters = computed(() => dropStale(this.view().filters, this.rows()));
  private readonly sorted = computed(() =>
    sortItems(filterItems(this.rows(), this.usedCats(), this.view().search, this.filters()), this.view().sort),
  );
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
  /** Only filters of the shown categories: a deleted or unused category's leftover filter neither filters nor counts. */
  protected readonly activeChips = computed(() =>
    this.usedCats().flatMap((c) => {
      const f = this.filters()[c.id];
      const vals = Array.isArray(f) ? f : f?.trim() ? [f.trim()] : [];
      return vals.map((value) => ({
        key: c.id + '|' + value,
        catId: c.id,
        value,
        color: c.color,
        label: `${c.name}: ${value === EMPTY ? '(empty)' : value}`,
      }));
    }),
  );

  constructor() {
    // Asked to reveal a track this crate's view hides: show everything rather than leave the user looking for it.
    effect(() => {
      const id = this.reveal.target();
      untracked(() => {
        if (id && this.crate()?.tracks.some((t) => t.id === id) && !this.shown().some((s) => s.t.id === id)) this.clearAll();
      });
    });
  }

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

  /** A hidden column can't stay the sort key or keep filtering invisibly. */
  protected dropColumn(catId: string): void {
    const { sort, filters } = this.view();
    const { [catId]: _dropped, ...rest } = filters;
    this.setView({ filters: rest, sort: sort.by === catId ? { by: null, desc: false } : sort });
  }

  protected addTracks(): void {
    this.tabs.showHome();
    void this.router.navigate(['/library'], { queryParams: { addTo: 'crate:' + this.id() } });
  }

  protected manageCategories(): void {
    void this.router.navigate(['/categories'], { queryParams: { crate: this.id() } });
  }
}
