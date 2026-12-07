import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Category, CategoryValue, CrateTrack } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { trackName } from '../core/media';
import { valuesOf } from './crate-filter';

/** A crate track's details: its category values (global, belong to the file) plus this crate's loop and favorite. */
@Component({
  selector: 'ekho-crate-track-page',
  imports: [RouterLink],
  template: `
    @if (track(); as t) {
      <div class="page">
        <div class="page-header">
          <button class="icon-btn" type="button" title="Back to the crate" (click)="back()">
            <span aria-hidden="true" class="icon">arrow_back</span>
          </button>
          <h1>{{ name() }}</h1>
        </div>
        <div class="column">
          <p class="path mono">{{ t.path }}</p>
          <p class="crate">
            In crate <a [routerLink]="['/crates', id()]">{{ crate()?.name }}</a>
          </p>

          <div class="card playback">
            <h2 class="eyebrow">In this crate</h2>
            <div class="row">
              <span class="lbl">Loop</span>
              <button
                class="icon-btn"
                type="button"
                [class.active]="loop()"
                [attr.aria-pressed]="loop()"
                title="Loop"
                (click)="loop.set(!loop())"
              >
                <span aria-hidden="true" class="icon">repeat</span>
              </button>
              <span class="faint">{{ loop() ? 'Repeats until stopped' : 'Plays once' }}</span>
            </div>
            <div class="row">
              <span class="lbl">Favorite</span>
              <button
                class="icon-btn fav"
                type="button"
                [class.active]="favorite()"
                [attr.aria-pressed]="favorite()"
                title="Favorite"
                (click)="favorite.set(!favorite())"
              >
                <span aria-hidden="true" class="icon" [class.filled]="favorite()">star</span>
              </button>
            </div>
          </div>

          <div class="card cats">
            <h2 class="eyebrow">Categories</h2>
            @for (c of categories(); track c.id) {
              <div class="field">
                <label class="lbl" [for]="'f-' + c.id"><span class="dot" [style.background]="c.color"></span>{{ c.name }}</label>
                <div class="editor">
                  @if (c.type === 'text') {
                    <input class="input wide" [id]="'f-' + c.id" [value]="one(c)" #field (input)="set(c, field.value)" spellcheck="false" />
                  } @else {
                    <div class="chips">
                      @for (o of optionsWith(c); track o) {
                        <button
                          class="chip toggle"
                          type="button"
                          [class.on]="many(c).includes(o)"
                          [disabled]="c.type === 'select' && !!one(c) && !many(c).includes(o)"
                          [style.--c]="c.color"
                          (click)="toggle(c, o)"
                        >
                          {{ o }}
                        </button>
                      } @empty {
                        <span class="faint">{{
                          c.type === 'tags' ? 'No tags yet. Add one below.' : 'No values yet. Add some on the Categories page.'
                        }}</span>
                      }
                    </div>
                    @if (c.type === 'tags') {
                      <div class="add">
                        <input
                          class="input tag"
                          #nt
                          [id]="'f-' + c.id"
                          placeholder="Add a tag"
                          spellcheck="false"
                          (keydown.enter)="addTag(c, nt)"
                        />
                        <button class="btn" type="button" (click)="addTag(c, nt)">
                          <span aria-hidden="true" class="icon">add</span>Add
                        </button>
                      </div>
                    }
                  }
                </div>
              </div>
            } @empty {
              <p class="faint">
                No categories yet. <a class="link" routerLink="/categories" [queryParams]="{ crate: id() }">Create some</a> to describe your
                tracks.
              </p>
            }
            <p class="note">
              <span aria-hidden="true" class="icon">info</span>Category values belong to the track and apply in every crate it is in.
            </p>
          </div>

          <div class="footer">
            <button class="btn" type="button" (click)="back()">Cancel</button>
            <button class="btn primary" type="button" [disabled]="!dirty()" (click)="save()">
              <span aria-hidden="true" class="icon">check</span>Save
            </button>
          </div>
        </div>
      </div>
    } @else {
      <div class="page">
        <div class="empty-state">
          <span aria-hidden="true" class="icon">search_off</span>
          <p>Track not found.</p>
          <a class="btn" [routerLink]="['/crates', id()]">Back to the crate</a>
        </div>
      </div>
    }
  `,
  styles: `
    .page {
      padding-bottom: 0; /* the sticky footer reaches the bottom edge */
    }
    .footer {
      position: sticky;
      bottom: 0;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 0;
      border-top: 1px solid var(--line);
      background: var(--bg-0);
    }
    .column {
      max-width: 820px;
      margin-inline: auto;
    }
    .path {
      color: var(--text-dim);
      font-size: 12px;
      user-select: text;
    }
    .crate {
      margin: 4px 0 18px;
      color: var(--text-dim);
      a {
        color: var(--yellow);
      }
    }
    .card {
      margin-bottom: 16px;
      h2 {
        margin-bottom: 12px;
      }
    }
    .row,
    .field {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 40px;
    }
    .field {
      align-items: flex-start;
      padding: 6px 0;
    }
    .lbl {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: none;
      width: 140px;
      min-height: 32px;
      color: var(--text);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .icon-btn.fav.active {
      color: var(--gold);
    }
    .editor {
      flex: 1;
      min-width: 0;
    }
    .wide {
      width: 100%;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-height: 32px;
    }
    .chip.toggle {
      height: 26px;
      font-family: inherit;
      cursor: pointer;
      opacity: 0.5;
      &.on {
        opacity: 1;
        background: color-mix(in srgb, var(--c) 28%, transparent);
      }
    }
    .chip.toggle:disabled {
      opacity: 0.2;
      cursor: not-allowed;
    }
    .add {
      display: flex;
      gap: 8px;
      margin-top: 8px;
      .input {
        width: 220px;
      }
    }
    .link {
      color: var(--yellow);
    }
    .note {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 12px;
      color: var(--text-dim);
      font-size: 12px;
    }
  `,
})
export class CrateTrackPage {
  /** Route params. */
  readonly id = input.required<string>();
  readonly trackId = input.required<string>();

  private readonly store = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly crate = computed(() => this.store.data().crates.find((c) => c.id === this.id()));
  protected readonly track = computed(() => this.crate()?.tracks.find((t) => t.id === this.trackId()));
  protected readonly name = computed(() => trackName(this.track()?.path ?? ''));
  protected readonly categories = computed(() => this.store.data().categories);

  // The draft: nothing is written until Save.
  private readonly values = signal<Record<string, CategoryValue>>({});
  protected readonly loop = signal(false);
  protected readonly favorite = signal(false);
  private readonly saved = signal('');
  private readonly ready = signal(false);
  /** The flags as loaded: Save writes only those changed here, not ones changed meanwhile from the player bar or the table. */
  private loadedFlags = { loop: false, favorite: false };

  /** Draft values without empty entries. */
  private readonly clean = computed(() => {
    const out: Record<string, CategoryValue> = {};
    for (const c of this.categories()) {
      const vals = [...new Set(valuesOf(this.values()[c.id]).map((v) => v.trim()))];
      if (!vals.length) continue;
      out[c.id] = c.type === 'multi' || c.type === 'tags' ? vals : vals[0];
    }
    return out;
  });
  private readonly snapshot = computed(() => JSON.stringify([this.clean(), this.loop(), this.favorite()]));
  protected readonly dirty = computed(() => this.ready() && this.snapshot() !== this.saved());

  constructor() {
    // Load the draft once, when the track first resolves.
    effect(() => {
      const t = this.track();
      if (!t || this.ready()) return;
      untracked(() => {
        this.values.set({ ...(this.store.data().tracks[t.path]?.values ?? {}) });
        this.loop.set(t.loop);
        this.favorite.set(t.favorite);
        this.loadedFlags = { loop: t.loop, favorite: t.favorite };
        this.ready.set(true);
        this.saved.set(this.snapshot());
      });
    });
  }

  /** Used by the route's canDeactivate guard. */
  async canLeave(): Promise<boolean> {
    return (
      !this.dirty() ||
      this.dialogs.confirm({ title: 'Discard changes?', message: 'This track has unsaved changes.', okText: 'Discard', danger: true })
    );
  }

  protected one(c: Category): string {
    return valuesOf(this.values()[c.id])[0] ?? '';
  }
  protected many(c: Category): string[] {
    return valuesOf(this.values()[c.id]);
  }
  /** The options plus draft values that are not options (e.g. a select value whose option was deleted). */
  protected optionsWith(c: Category): string[] {
    return [...c.options, ...this.many(c).filter((v) => !c.options.includes(v))];
  }

  protected set(c: Category, value: string): void {
    this.values.update((v) => ({ ...v, [c.id]: value }));
  }
  protected toggle(c: Category, option: string): void {
    const cur = this.many(c);
    this.values.update((v) => ({ ...v, [c.id]: cur.includes(option) ? cur.filter((x) => x !== option) : [...cur, option] }));
  }
  /** Adds the typed tag (an existing option matches case-insensitively) and selects it. */
  protected addTag(c: Category, input: HTMLInputElement): void {
    const tag = input.value.trim();
    input.value = '';
    input.focus();
    if (!tag) return;
    const value = this.optionsWith(c).find((o) => o.toLowerCase() === tag.toLowerCase()) ?? tag;
    if (!this.many(c).includes(value)) this.values.update((v) => ({ ...v, [c.id]: [...this.many(c), value] }));
  }

  protected save(): void {
    const t = this.track();
    if (!t) return;
    const clean = this.clean();
    const flags: Partial<CrateTrack> = {};
    if (this.loop() !== this.loadedFlags.loop) flags.loop = this.loop();
    if (this.favorite() !== this.loadedFlags.favorite) flags.favorite = this.favorite();
    this.store.update((d) => ({
      ...d,
      // New tags join the category's options.
      categories: d.categories.map((c) => {
        const fresh = c.type === 'tags' ? valuesOf(clean[c.id]).filter((v) => !c.options.includes(v)) : [];
        return fresh.length ? { ...c, options: [...c.options, ...fresh] } : c;
      }),
      tracks: { ...d.tracks, [t.path]: { ...d.tracks[t.path], values: clean } },
      crates: d.crates.map((c) =>
        c.id === this.id() ? { ...c, tracks: c.tracks.map((x) => (x.id === t.id ? { ...x, ...flags } : x)) } : c,
      ),
    }));
    this.saved.set(this.snapshot());
    this.back();
  }

  protected back(): void {
    void this.router.navigate(['/crates', this.id()]);
  }
}
