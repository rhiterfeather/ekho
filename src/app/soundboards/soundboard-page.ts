import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { CategoryValue, Soundboard, SoundboardSound } from '../../../shared/data';
import { BrowserTabs } from '../browser/browser-tabs';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { trackName } from '../core/media';
import { PluralPipe } from '../core/plural';
import { sameList } from '../core/same-list';
import { LibraryStore } from '../library/library-store';
import { EMPTY, activeFilterCount, countValues, filterItems, isUsed, valuesOf, type Filters } from './soundboard-filter';
import { SoundboardPlayer } from './soundboard-player';

const MAX_CHIPS = 6; // ponytail: a fixed chip count approximates "two rows"; the rest go into "+N".

/** A board track's display data: everything except the sound's own volume/loop. */
interface TrackRow {
  path: string;
  name: string;
  values: Record<string, CategoryValue>;
  missing: boolean;
  chips: { color: string; value: string; cat: string }[];
  tooltip: string;
}
@Component({
  selector: 'echo-soundboard-page',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, RouterLink, PluralPipe],
  template: `
    @if (board(); as b) {
      <div class="page">
        <div class="head">
          <button class="icon-btn" type="button" title="All soundboards" routerLink="/soundboards"><span class="icon">arrow_back</span></button>
          <h1>
            {{ b.name }}
            <button class="icon-btn" type="button" title="Rename" (click)="rename()"><span class="icon">edit</span></button>
          </h1>
          <span class="sub">{{ b.sounds.length | plural: 'sound' }}</span>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="manageCategories()"><span class="icon">sell</span>Manage categories</button>
        </div>
        <div class="toolbar controls-row">
          <span class="icon vol-icon">{{ b.volume === 0 ? 'volume_off' : 'volume_up' }}</span>
          <input class="slider vol" type="range" min="0" max="1" step="0.01" aria-label="Board volume" title="Board volume" [value]="b.volume" [style.--p]="b.volume * 100 + '%'" #boardVol (input)="setBoardVolume(+boardVol.value)" />
          <button class="btn" type="button" [disabled]="!b.sounds.length" (click)="resetVolumes()"><span class="icon">tune</span>Reset track volumes</button>
          <button class="btn" type="button" [class.on]="allLoop()" [disabled]="!b.sounds.length" [title]="allLoop() ? 'Turn loop off for every sound' : 'Turn loop on for every sound'" (click)="toggleLoopAll()"><span class="icon">repeat</span>Loop all</button>
          <button class="btn" type="button" [disabled]="!player.playingOnBoard(b.id)" (click)="player.stopBoard(b.id)"><span class="icon">stop</span>Stop all</button>
          <span class="spacer"></span>
          <button class="btn" type="button" (click)="addTracks()"><span class="icon">add</span>Add tracks</button>
          <button class="btn danger" type="button" (click)="remove()"><span class="icon">delete</span>Delete</button>
        </div>

        @if (b.sounds.length === 0) {
          <div class="empty-state">
            <span class="icon">library_music</span>
            <p>This board is empty. Add tracks from your library.</p>
            <button class="btn primary" type="button" (click)="addTracks()"><span class="icon">add</span>Add tracks</button>
          </div>
        } @else {
          <div class="searchbar">
            <span class="icon dim">search</span>
            <input class="input search" type="search" placeholder="Search sounds" [value]="search()" #searchBox (input)="search.set(searchBox.value)" />
            @if (usedCats().length) {
              <button class="btn" type="button" [class.on]="filterOpen()" (click)="filterOpen.set(!filterOpen())">
                <span class="icon">filter_list</span>Filters
                @if (activeCount()) {
                  <span class="badge">{{ activeCount() }}</span>
                }
              </button>
            }
          </div>
          @if (activeChips().length) {
            <div class="active">
              @for (a of activeChips(); track a.key) {
                <button class="chip removable" type="button" [style.--c]="a.color" (click)="removeActive(a.catId, a.value)">
                  {{ a.label }}<span class="icon">close</span>
                </button>
              }
              <button class="btn small" type="button" (click)="clearAll()">Clear all</button>
            </div>
          }
          <div class="body">
            @if (filterOpen() && usedCats().length) {
              <aside class="panel filters">
                @for (f of facets(); track f.cat.id) {
                  <section>
                    <h3 class="eyebrow"><span class="dot" [style.background]="f.cat.color"></span>{{ f.cat.name }}</h3>
                    @if (f.cat.kind === 'text') {
                      <input class="input" type="search" placeholder="Contains..." [value]="textFilter(f.cat.id)" #contains (input)="setText(f.cat.id, contains.value)" />
                    } @else {
                      @for (v of f.counts.values; track v.value) {
                        <label class="opt">
                          <input type="checkbox" [checked]="isOn(f.cat.id, v.value)" (change)="toggleFilter(f.cat.id, v.value)" />
                          <span class="lbl">{{ v.value }}</span><span class="badge">{{ v.count }}</span>
                        </label>
                      }
                      @if (f.counts.empty) {
                        <label class="opt">
                          <input type="checkbox" [checked]="isOn(f.cat.id, EMPTY)" (change)="toggleFilter(f.cat.id, EMPTY)" />
                          <span class="lbl faint">(empty)</span><span class="badge">{{ f.counts.empty }}</span>
                        </label>
                      }
                    }
                  </section>
                }
                <section>
                  <h3 class="eyebrow">Legend</h3>
                  <div class="chips">
                    @for (c of usedCats(); track c.id) {
                      <span class="chip" [style.--c]="c.color">{{ c.name }}</span>
                    }
                  </div>
                </section>
              </aside>
            }
            @if (shown().length === 0) {
              <div class="empty-state grow">
                <span class="icon">search_off</span>
                <p>No sounds match.</p>
                <button class="btn" type="button" (click)="clearAll(); search.set('')">Clear search and filters</button>
              </div>
            } @else {
              <div class="grid">
                @for (r of shown(); track r.sound.id) {
                  <div class="card sound" role="button" tabindex="0" [class.playing]="player.isPlaying(r.sound.id)" [class.missing]="r.missing"
                    (click)="player.toggle(b.id, r.sound.id)" (keydown.enter)="player.toggle(b.id, r.sound.id)">
                    <div class="top">
                      <span class="icon state filled">{{ player.isPlaying(r.sound.id) ? 'stop_circle' : 'play_circle' }}</span>
                      <span class="title" [title]="r.sound.path">{{ r.name }}</span>
                      @if (r.missing) {
                        <span class="badge miss">missing</span>
                      }
                    </div>
                    <div class="chips">
                      @for (c of r.chips.slice(0, MAX_CHIPS); track $index) {
                        <span class="chip" [style.--c]="c.color">{{ c.value }}</span>
                      }
                      @if (r.chips.length > MAX_CHIPS) {
                        <span class="chip more" [title]="r.tooltip">+{{ r.chips.length - MAX_CHIPS }}</span>
                      }
                    </div>
                    <div class="controls" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                      <button class="icon-btn" type="button" title="Loop" [class.active]="r.sound.loop" (click)="patch(r.sound.id, { loop: !r.sound.loop })">
                        <span class="icon">repeat</span>
                      </button>
                      <input class="slider" type="range" min="0" max="1" step="0.01" title="Sound volume" [value]="r.sound.volume" [style.--p.%]="r.sound.volume * 100"
                        #soundVol (input)="patch(r.sound.id, { volume: +soundVol.value })" />
                      <button class="icon-btn" type="button" title="Edit track details" (click)="edit(r.sound.id)"><span class="icon">edit</span></button>
                      <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu"><span class="icon">more_vert</span></button>
                      <ng-template #menu>
                        <div class="menu" cdkMenu>
                          <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="edit(r.sound.id)"><span class="icon">edit</span>Edit details</button>
                          <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="removeSound(r.sound.id)"><span class="icon">playlist_remove</span>Remove from board</button>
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
        }
      </div>
    } @else {
      <div class="page">
        <div class="empty-state">
          <span class="icon">search_off</span>
          <p>Soundboard not found.</p>
          <a class="btn" routerLink="/soundboards">Back to soundboards</a>
        </div>
      </div>
    }
  `,
  styles: `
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
    .vol {
      width: 120px;
    }
    .vol-icon {
      color: var(--text-dim);
    }
    .controls-row {
      margin-bottom: 16px;
    }
    .toolbar,
    .searchbar,
    .active {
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
      border-color: var(--neon-cyan);
      color: var(--neon-cyan);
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
      align-items: flex-start;
      gap: 16px;
    }
    .filters {
      flex: none;
      width: 240px;
      padding: 12px 14px;
      max-height: calc(100vh - 330px);
      overflow-y: auto;
      section {
        margin-bottom: 14px;
      }
      h3 {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 6px;
      }
      .input {
        width: 100%;
      }
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .opt {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 2px 0;
      cursor: pointer;
      input {
        accent-color: var(--neon-cyan);
      }
      .lbl {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .grow {
      flex: 1;
    }
    .grid {
      flex: 1;
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 12px;
    }
    .sound {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-height: 112px;
      padding: 12px 14px 10px;
      overflow: hidden;
      cursor: pointer;
      transition: border-color 0.15s, box-shadow 0.15s;
      &:hover {
        border-color: var(--text-faint);
      }
      &.playing {
        border-color: var(--neon-lime);
        box-shadow: 0 0 14px color-mix(in srgb, var(--neon-lime) 45%, transparent), inset 0 0 18px color-mix(in srgb, var(--neon-lime) 10%, transparent);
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
      color: var(--neon-lime);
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
      background: color-mix(in srgb, var(--neon-red) 22%, transparent);
      color: var(--neon-red);
    }
    .chip.more {
      --c: var(--text-dim);
      cursor: help;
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
      background: var(--neon-lime);
      box-shadow: 0 0 8px var(--neon-lime);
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
  private readonly router = inject(Router);
  private readonly tabs = inject(BrowserTabs);

  protected readonly EMPTY = EMPTY;
  protected readonly MAX_CHIPS = MAX_CHIPS;
  protected readonly search = signal('');
  protected readonly filters = signal<Filters>({});
  protected readonly filterOpen = signal(false);

  protected readonly board = computed(() => this.store.data().soundboards.find((b) => b.id === this.id()));

  // Rows, facets and filtering depend on paths, track values and categories only: a volume/loop
  // edit changes `board` but none of these, so only the cheap join in `shown` re-runs while dragging.
  private readonly paths = computed(() => (this.board()?.sounds ?? []).map((s) => s.path), { equal: sameList });
  private readonly tracks = computed(() => this.store.data().tracks);
  private readonly categories = computed(() => this.store.data().categories);

  /** Board tracks sorted by name, with their values and chips. */
  private readonly rows = computed<TrackRow[]>(() => {
    const tracks = this.tracks();
    const categories = this.categories();
    return this.paths()
      .map((path) => {
        const values = tracks[path]?.values ?? {};
        const chips = categories.flatMap((c) => valuesOf(values[c.id]).map((value) => ({ color: c.color, value, cat: c.name })));
        return {
          path,
          name: trackName(path),
          values,
          chips,
          tooltip: chips.map((c) => `${c.cat}: ${c.value}`).join('\n'),
          missing: this.library.isMissing(path),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  });

  protected readonly usedCats = computed(() => this.categories().filter((c) => isUsed(this.rows(), c)));
  protected readonly facets = computed(() => this.usedCats().map((cat) => ({ cat, counts: countValues(this.rows(), cat) })));
  private readonly matched = computed(() => filterItems(this.rows(), this.usedCats(), this.search(), this.filters()));
  /** The matching rows joined with their sounds (a board holds each path once). */
  protected readonly shown = computed(() => {
    const byPath = new Map((this.board()?.sounds ?? []).map((s) => [s.path, s]));
    return this.matched().map((r) => ({ ...r, sound: byPath.get(r.path)! }));
  });
  protected readonly activeCount = computed(() => activeFilterCount(this.filters()));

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


  // --- filters
  protected isOn(catId: string, value: string): boolean {
    const f = this.filters()[catId];
    return Array.isArray(f) && f.includes(value);
  }
  protected textFilter(catId: string): string {
    const f = this.filters()[catId];
    return typeof f === 'string' ? f : '';
  }
  protected toggleFilter(catId: string, value: string): void {
    this.filters.update((all) => {
      const cur = Array.isArray(all[catId]) ? (all[catId] as string[]) : [];
      return { ...all, [catId]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] };
    });
  }
  protected setText(catId: string, value: string): void {
    this.filters.update((all) => ({ ...all, [catId]: value }));
  }
  protected removeActive(catId: string, value: string): void {
    if (typeof this.filters()[catId] === 'string') this.setText(catId, '');
    else this.toggleFilter(catId, value);
  }
  protected clearAll(): void {
    this.filters.set({});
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

  protected setBoardVolume(volume: number): void {
    this.updateBoard((b) => ({ ...b, volume }));
  }
  private updateBoard(fn: (b: Soundboard) => Soundboard): void {
    this.store.updateSoundboard(this.id(), fn);
  }

  protected async rename(): Promise<void> {
    const name = await this.dialogs.promptRename('soundboard', this.board()?.name);
    if (name) this.updateBoard((b) => ({ ...b, name }));
  }

  protected async resetVolumes(): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: 'Reset track volumes',
      message: 'Set every sound on this board to 100%, so each plays at exactly the board volume?',
      okText: 'Reset',
    });
    if (ok) this.updateBoard((b) => ({ ...b, sounds: b.sounds.map((s) => ({ ...s, volume: 1 })) }));
  }

  protected async remove(): Promise<void> {
    const b = this.board();
    if (!b || !(await this.dialogs.confirmDelete('soundboard', b.name))) return;
    this.store.deleteSoundboard(b.id);
    void this.router.navigate(['/soundboards']);
  }

  protected removeSound(soundId: string): void {
    this.updateBoard((b) => ({ ...b, sounds: b.sounds.filter((s) => s.id !== soundId) }));
  }

  // --- navigation
  protected addTracks(): void {
    this.tabs.showHome();
    void this.router.navigate(['/library'], { queryParams: { addTo: 'soundboard:' + this.id() } });
  }
  protected manageCategories(): void {
    void this.router.navigate(['/categories'], { queryParams: { board: this.id() } });
  }
  protected edit(soundId: string): void {
    void this.router.navigate(['/soundboards', this.id(), 'sounds', soundId]);
  }
}
