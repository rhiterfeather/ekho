import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Category, CategoryValue } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { trackName } from '../core/media';
import { valuesOf } from './soundboard-filter';

@Component({
  selector: 'echo-sound-detail-page',
  imports: [RouterLink],
  template: `
    @if (sound(); as s) {
      <div class="page">
        <div class="page-header">
          <button class="icon-btn" type="button" title="Back to the board" (click)="cancel()"><span class="icon">arrow_back</span></button>
          <h1>{{ name() }}</h1>
          <div class="actions">
            <button class="btn" type="button" (click)="cancel()">Cancel</button>
            <button class="btn primary" type="button" [disabled]="!dirty()" (click)="save()"><span class="icon">check</span>Save</button>
          </div>
        </div>
        <p class="path mono">{{ s.path }}</p>
        <p class="board">On soundboard <a [routerLink]="['/soundboards', id()]">{{ board()?.name }}</a></p>

        <div class="card playback">
          <h2>Playback</h2>
          <div class="row">
            <span class="lbl">Volume</span>
            <input class="slider" type="range" min="0" max="1" step="0.01" [value]="volume()" [style.--p.%]="volume() * 100" (input)="volume.set(+val($event))" />
            <span class="mono pct">{{ (volume() * 100).toFixed(0) }}%</span>
          </div>
          <div class="row">
            <span class="lbl">Loop</span>
            <button class="icon-btn" type="button" [class.active]="loop()" title="Loop" (click)="loop.set(!loop())"><span class="icon">repeat</span></button>
          </div>
        </div>

        <div class="card cats">
          <h2>Categories</h2>
          @for (c of categories(); track c.id) {
            <div class="field">
              <label class="lbl" [for]="'f-' + c.id"><span class="dot" [style.background]="c.color"></span>{{ c.name }}</label>
              <div class="editor">
                @if (c.kind === 'text') {
                  <input class="input wide" [id]="'f-' + c.id" [value]="one(c)" (input)="set(c, val($event))" spellcheck="false" />
                } @else {
                  <div class="chips">
                    @for (o of optionsWith(c); track o) {
                      <button class="chip toggle" type="button" [class.on]="many(c).includes(o)" [disabled]="c.kind === 'select' && !!one(c) && !many(c).includes(o)"
                        [style.--c]="c.color" (click)="toggle(c, o)">{{ o }}</button>
                    } @empty {
                      <span class="faint">{{ c.kind === 'tags' ? 'No tags yet. Add one below.' : 'No options yet. Add some on the Categories page.' }}</span>
                    }
                  </div>
                  @if (c.kind === 'tags') {
                    <div class="add">
                      <input class="input tag" #nt [id]="'f-' + c.id" placeholder="Add a tag" spellcheck="false" (keydown.enter)="addTag(c, nt)" />
                      <button class="btn" type="button" (click)="addTag(c, nt)"><span class="icon">add</span>Add</button>
                    </div>
                  }
                }
              </div>
            </div>
          } @empty {
            <p class="faint">No categories yet. <a class="link" routerLink="/categories" [queryParams]="{ board: id() }">Create some</a> to describe your tracks.</p>
          }
          <p class="note"><span class="icon">info</span>Category values belong to the track and apply everywhere it is used.</p>
        </div>
      </div>
    } @else {
      <div class="page">
        <div class="empty-state">
          <span class="icon">search_off</span>
          <p>Sound not found.</p>
          <a class="btn" [routerLink]="['/soundboards', id()]">Back to the soundboard</a>
        </div>
      </div>
    }
  `,
  styles: `
    .page {
      max-width: 820px;
    }
    .path {
      color: var(--text-dim);
      font-size: 12px;
      user-select: text;
    }
    .board {
      margin: 4px 0 18px;
      color: var(--text-dim);
      a {
        color: var(--neon-cyan);
      }
    }
    .card {
      margin-bottom: 16px;
      h2 {
        margin-bottom: 12px;
        color: var(--text-dim);
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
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
    .row .slider {
      width: 220px;
    }
    .pct {
      color: var(--text-dim);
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
        box-shadow: 0 0 8px color-mix(in srgb, var(--c) 35%, transparent);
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
    .faint {
      color: var(--text-faint);
    }
    .link {
      color: var(--neon-cyan);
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
export class SoundDetailPage {
  /** Route params. */
  readonly id = input.required<string>();
  readonly soundId = input.required<string>();

  private readonly store = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly board = computed(() => this.store.data().soundboards.find((b) => b.id === this.id()));
  protected readonly sound = computed(() => this.board()?.sounds.find((s) => s.id === this.soundId()));
  protected readonly name = computed(() => trackName(this.sound()?.path ?? ''));
  protected readonly categories = computed(() => this.store.data().categories);

  // The draft: nothing is written until Save.
  private readonly values = signal<Record<string, CategoryValue>>({});
  protected readonly volume = signal(1);
  protected readonly loop = signal(false);
  private readonly saved = signal('');
  private readonly ready = signal(false);

  /** Draft values without empty entries. */
  private readonly clean = computed(() => {
    const out: Record<string, CategoryValue> = {};
    for (const c of this.categories()) {
      const vals = [...new Set(valuesOf(this.values()[c.id]).map((v) => v.trim()))];
      if (!vals.length) continue;
      out[c.id] = c.kind === 'multi' || c.kind === 'tags' ? vals : vals[0];
    }
    return out;
  });
  private readonly snapshot = computed(() => JSON.stringify([this.clean(), this.volume(), this.loop()]));
  protected readonly dirty = computed(() => this.ready() && this.snapshot() !== this.saved());

  constructor() {
    // Load the draft once, when the sound first resolves.
    effect(() => {
      const s = this.sound();
      if (!s || this.ready()) return;
      untracked(() => {
        this.values.set({ ...(this.store.data().tracks[s.path]?.values ?? {}) });
        this.volume.set(s.volume);
        this.loop.set(s.loop);
        this.ready.set(true);
        this.saved.set(this.snapshot());
      });
    });
  }

  /** Used by the route's canDeactivate guard. */
  async canLeave(): Promise<boolean> {
    return !this.dirty() || this.dialogs.confirm({ title: 'Discard changes?', message: 'This sound has unsaved changes.', okText: 'Discard', danger: true });
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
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
    const s = this.sound();
    if (!s) return;
    const clean = this.clean();
    this.store.update((d) => ({
      ...d,
      // New tags join the category's options.
      categories: d.categories.map((c) => {
        const fresh = c.kind === 'tags' ? valuesOf(clean[c.id]).filter((v) => !c.options.includes(v)) : [];
        return fresh.length ? { ...c, options: [...c.options, ...fresh] } : c;
      }),
      tracks: { ...d.tracks, [s.path]: { ...d.tracks[s.path], values: clean } },
      soundboards: d.soundboards.map((b) =>
        b.id === this.id() ? { ...b, sounds: b.sounds.map((x) => (x.id === s.id ? { ...x, volume: this.volume(), loop: this.loop() } : x)) } : b,
      ),
    }));
    this.saved.set(this.snapshot());
    this.back();
  }

  protected cancel(): void {
    this.back();
  }

  private back(): void {
    void this.router.navigate(['/soundboards', this.id()]);
  }
}
