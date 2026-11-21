import { Component, Injector, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Category, CategoryKind } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { CHIP_COLORS } from '../core/media';
import { addOption, deleteCategory, deleteOption, optionUsage, renameOption } from './category-ops';

const KINDS: { kind: CategoryKind; label: string; help: string }[] = [
  { kind: 'text', label: 'Free text', help: 'One piece of text per track, such as a note. Filter by "contains".' },
  { kind: 'select', label: 'Single select', help: 'Exactly one value from a list you define, such as Type: Loop or One-shot.' },
  { kind: 'multi', label: 'Multi select', help: 'Any number of values from a fixed list, such as Mood: Calm and Epic.' },
  { kind: 'tags', label: 'Tags', help: 'Like multi select, but you can also type new values on the spot; they join the list.' },
];

@Component({
  selector: 'echo-categories-page',
  imports: [RouterLink],
  template: `
    <div class="page">
      <div class="page-header">
        <button class="icon-btn" type="button" [title]="board() ? 'Back to the board' : 'All soundboards'" [routerLink]="board() ? ['/soundboards', board()] : ['/soundboards']">
          <span class="icon">arrow_back</span>
        </button>
        <h1>Categories</h1>
      </div>
      <p class="intro">
        Categories describe your tracks so soundboards can be searched and filtered. Values belong to the track and apply everywhere it is used.
      </p>

      <div class="kinds">
        @for (k of kinds; track k.kind) {
          <div class="kind"><b>{{ k.label }}</b><span>{{ k.help }}</span></div>
        }
      </div>

      <div class="card create">
        <h2>New category</h2>
        <div class="form">
          <input class="input" placeholder="Name" [value]="newName()" (input)="newName.set(val($event))" (keydown.enter)="create()" spellcheck="false" />
          <select class="input" title="Kind" (change)="newKind.set(kindOf($event))">
            @for (k of kinds; track k.kind) {
              <option [value]="k.kind" [selected]="k.kind === newKind()">{{ k.label }}</option>
            }
          </select>
          <div class="swatches">
            @for (c of colors; track c) {
              <button class="swatch" type="button" [style.background]="c" [class.sel]="c === newColor()" [title]="c" (click)="newColor.set(c)"></button>
            }
          </div>
          <button class="btn primary" type="button" [disabled]="!newName().trim()" (click)="create()"><span class="icon">add</span>Create</button>
        </div>
      </div>

      <p class="faint note">A category's kind is fixed once created: existing values would not fit a different kind. To change it, create a new category.</p>
      @if (categories().length === 0) {
        <div class="empty-state"><span class="icon">sell</span>No categories yet.</div>
      }
      @for (c of categories(); track c.id) {
        <div class="card cat">
          <div class="head">
            <span class="chip" [style.--c]="c.color">{{ c.name }}</span>
            <span class="badge" [title]="'The kind cannot change after creation: existing values would not fit a different kind. Create a new category instead.'">{{ kindLabel(c.kind) }}</span>
            <span class="spacer"></span>
            <div class="swatches small">
              @for (col of colors; track col) {
                <button class="swatch" type="button" [style.background]="col" [class.sel]="col === c.color" title="Chip color" (click)="patch(c.id, { color: col })"></button>
              }
            </div>
            <button class="icon-btn" type="button" title="Rename category" (click)="rename(c)"><span class="icon">edit</span></button>
            <button class="icon-btn" type="button" title="Delete category" (click)="remove(c)"><span class="icon">delete</span></button>
          </div>
          @if (c.kind === 'text') {
            <p class="faint">Free text: no options.</p>
          } @else {
            <div class="options">
              @for (o of c.options; track o) {
                <span class="opt">
                  <span class="oname">{{ o }}</span>
                  <span class="badge" title="Tracks using this value">{{ usage(c, o) }}</span>
                  <button class="icon-btn" type="button" title="Rename value" (click)="renameOpt(c, o)"><span class="icon">edit</span></button>
                  <button class="icon-btn" type="button" title="Delete value" (click)="removeOpt(c, o)"><span class="icon">close</span></button>
                </span>
              } @empty {
                <span class="faint">No values yet.</span>
              }
            </div>
            <div class="add">
              <input class="input" placeholder="Add a value" #nv (keydown.enter)="addOpt(c, nv)" spellcheck="false" />
              <button class="btn" type="button" (click)="addOpt(c, nv)"><span class="icon">add</span>Add</button>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      max-width: 900px;
    }
    .intro {
      margin-bottom: 14px;
      color: var(--text-dim);
    }
    .kinds {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .kind {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-1);
      font-size: 12px;
      color: var(--text-dim);
      b {
        color: var(--text);
        font-size: 13px;
      }
    }
    .card {
      margin-bottom: 14px;
      h2 {
        margin-bottom: 10px;
        color: var(--text-dim);
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
    }
    .form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      .input:first-child {
        flex: 1;
        min-width: 160px;
      }
    }
    .swatches {
      display: flex;
      gap: 5px;
    }
    .swatch {
      width: 20px;
      height: 20px;
      padding: 0;
      border: 2px solid transparent;
      border-radius: 50%;
      cursor: pointer;
      &.sel {
        border-color: var(--text);
        box-shadow: 0 0 8px currentColor;
      }
    }
    .small .swatch {
      width: 14px;
      height: 14px;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
      .chip {
        height: 26px;
        font-size: 14px;
      }
    }
    .spacer {
      flex: 1;
    }
    .note {
      margin-bottom: 12px;
      font-size: 12px;
    }
    .faint {
      color: var(--text-faint);
    }
    .options {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }
    .opt {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 0 2px 0 10px;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--bg-1);
      .icon-btn {
        width: 24px;
        height: 24px;
        .icon {
          font-size: 16px;
        }
      }
    }
    .add {
      display: flex;
      gap: 8px;
      .input {
        width: 220px;
      }
    }
  `,
})
export class CategoriesPage {
  private readonly store = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  private readonly injector = inject(Injector);

  /** Query param: the board this page was opened from (back goes there). */
  readonly board = input<string>();

  protected readonly kinds = KINDS;
  protected readonly colors = CHIP_COLORS;
  protected readonly categories = computed(() => this.store.data().categories);
  protected readonly newName = signal('');
  protected readonly newKind = signal<CategoryKind>('select');
  protected readonly newColor = signal(CHIP_COLORS[0]);

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
  protected kindOf(e: Event): CategoryKind {
    return this.val(e) as CategoryKind;
  }
  protected kindLabel(kind: CategoryKind): string {
    return KINDS.find((k) => k.kind === kind)!.label;
  }
  protected usage(c: Category, option: string): number {
    return optionUsage(this.store.data(), c.id, option);
  }

  protected create(): void {
    const name = this.newName().trim();
    if (!name) return;
    const cat: Category = { id: crypto.randomUUID(), name, kind: this.newKind(), options: [], color: this.newColor() };
    this.store.update((d) => ({ ...d, categories: [...d.categories, cat] }));
    this.newName.set('');
    // the next category gets the next color
    this.newColor.set(CHIP_COLORS[(CHIP_COLORS.indexOf(cat.color) + 1) % CHIP_COLORS.length]);
  }

  protected patch(id: string, p: Partial<Category>): void {
    this.store.update((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  }

  protected async rename(c: Category): Promise<void> {
    const name = await this.dialogs.prompt({ title: 'Rename category', label: 'Name', value: c.name, okText: 'Rename' });
    if (name) this.patch(c.id, { name });
  }

  protected async remove(c: Category): Promise<void> {
    const d = this.store.data();
    const n = Object.values(d.tracks).filter((t) => t.values[c.id] !== undefined).length;
    const ok = await this.dialogs.confirm({
      title: 'Delete category',
      message: `Delete "${c.name}"? Its values are removed from ${n} ${n === 1 ? 'track' : 'tracks'}.`,
      okText: 'Delete',
      danger: true,
    });
    if (ok) this.store.update((x) => deleteCategory(x, c.id));
  }

  /** Adds the input's value, keeps focus in it and scrolls it into view once the new option has pushed it down. */
  protected addOpt(c: Category, input: HTMLInputElement): void {
    this.store.update((d) => addOption(d, c.id, input.value));
    input.value = '';
    input.focus();
    afterNextRender(() => input.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
  }

  protected async renameOpt(c: Category, option: string): Promise<void> {
    const name = await this.dialogs.prompt({ title: 'Rename value', label: `New name for "${option}" (renamed on every track)`, value: option, okText: 'Rename' });
    if (name) this.store.update((d) => renameOption(d, c.id, option, name));
  }

  protected async removeOpt(c: Category, option: string): Promise<void> {
    const n = this.usage(c, option);
    const ok = await this.dialogs.confirm({
      title: 'Delete value',
      message: `Delete "${option}"? It is removed from ${n} ${n === 1 ? 'track' : 'tracks'}.`,
      okText: 'Delete',
      danger: true,
    });
    if (ok) this.store.update((d) => deleteOption(d, c.id, option));
  }
}
