import { Dialog } from '@angular/cdk/dialog';
import { Component, Injector, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { Category, CategoryType } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { themeTileColors } from '../core/media';
import { plural } from '../core/plural';
import { sameList } from '../core/same-list';
import { valuesOf } from '../crates/crate-filter';
import { addOption, deleteCategory, deleteOption, nextColor, optionUsage, renameOption, sortAllOptions, usageKey } from './category-ops';
import { DeleteValueDialog, type DeleteValueOptions } from './delete-value-dialog';

const TYPES: { type: CategoryType; label: string; help: string }[] = [
  { type: 'text', label: 'Free text', help: 'One piece of text per track, such as a note. Filter by "contains".' },
  { type: 'select', label: 'Single select', help: 'Exactly one value from a list you define, such as Mood: Calm or Epic.' },
  { type: 'multi', label: 'Multi select', help: 'Any number of values from a list you define, such as Mood: Calm and Epic.' },
  { type: 'tags', label: 'Tags', help: 'Like multi select, but you can also type new values on the spot; they join the list.' },
];

@Component({
  selector: 'ekho-categories-page',
  imports: [RouterLink],
  template: `
    <div class="page">
      <div class="page-header">
        <button
          class="icon-btn"
          type="button"
          [title]="crate() ? 'Back to the crate' : 'All crates'"
          [routerLink]="crate() ? ['/crates', crate()] : ['/crates']"
        >
          <span aria-hidden="true" class="icon">arrow_back</span>
        </button>
        <h1>Categories</h1>
      </div>
      <div class="column">
        <p class="intro">Use categories to sort and filter crates. A track's values are the same in every crate.</p>

        <div class="types">
          @for (t of types; track t.type) {
            <div class="type">
              <b>{{ t.label }}</b><span>{{ t.help }}</span>
            </div>
          }
        </div>

        <div class="card create">
          <h2 class="eyebrow">New category</h2>
          <div class="form">
            <input
              class="input"
              placeholder="Name"
              aria-label="New category name"
              [value]="newName()"
              #nameBox
              (input)="newName.set(nameBox.value)"
              (keydown.enter)="create()"
              spellcheck="false"
            />
            <select class="input" title="Type" #typeBox (change)="newType.set(typeOf(typeBox.value))">
              @for (t of types; track t.type) {
                <option [value]="t.type" [selected]="t.type === newType()">{{ t.label }}</option>
              }
            </select>
            <div class="swatches">
              @for (c of colors; track c) {
                <button
                  class="swatch"
                  type="button"
                  [style.background]="c"
                  [class.sel]="c === newColor()"
                  [attr.aria-pressed]="c === newColor()"
                  [title]="'Color ' + c"
                  (click)="newColor.set(c)"
                ></button>
              }
            </div>
            <button class="btn primary" type="button" [disabled]="!newName().trim()" (click)="create()">
              <span aria-hidden="true" class="icon">add</span>Create
            </button>
          </div>
        </div>

        <p class="faint note">
          A category's type is fixed once created: existing values would not fit a different type. To change it, create a new category.
        </p>
        @if (categories().length === 0) {
          <div class="empty-state"><span aria-hidden="true" class="icon">sell</span>No categories yet.</div>
        }
        @for (c of categories(); track c.id) {
          <div class="card cat">
            <div class="head">
              <span class="chip" [style.--c]="c.color">{{ c.name }}</span>
              <span class="badge" title="A category's type can't be changed. To use another type, create a new category.">{{
                typeLabel(c.type)
              }}</span>
              <span class="spacer"></span>
              <div class="swatches small">
                @for (col of colors; track col) {
                  <button
                    class="swatch"
                    type="button"
                    [style.background]="col"
                    [class.sel]="col === c.color"
                    [attr.aria-pressed]="col === c.color"
                    [title]="'Chip color ' + col"
                    (click)="patch(c.id, { color: col })"
                  ></button>
                }
              </div>
              <button class="icon-btn" type="button" title="Rename category" (click)="rename(c)">
                <span aria-hidden="true" class="icon">edit</span>
              </button>
              <button class="icon-btn" type="button" title="Delete category" (click)="remove(c)">
                <span aria-hidden="true" class="icon">delete</span>
              </button>
            </div>
            @if (c.type === 'text') {
              <p class="faint">Free text: no options.</p>
            } @else {
              <div class="options">
                @for (o of c.options; track o) {
                  <span class="opt">
                    <span class="oname">{{ o }}</span>
                    <span class="badge" title="Tracks using this value">{{ usage(c, o) }}</span>
                    <button class="icon-btn" type="button" title="Rename value" (click)="renameOpt(c, o)">
                      <span aria-hidden="true" class="icon">edit</span>
                    </button>
                    <button class="icon-btn" type="button" title="Delete value" (click)="removeOpt(c, o)">
                      <span aria-hidden="true" class="icon">close</span>
                    </button>
                  </span>
                } @empty {
                  <span class="faint">No values yet.</span>
                }
              </div>
              <div class="add">
                <input
                  class="input"
                  placeholder="Add a value"
                  [attr.aria-label]="'Add a value to ' + c.name"
                  #nv
                  (keydown.enter)="addOpt(c, nv)"
                  spellcheck="false"
                />
                <button class="btn" type="button" (click)="addOpt(c, nv)"><span aria-hidden="true" class="icon">add</span>Add</button>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .column {
      max-width: 900px;
      margin-inline: auto;
    }
    .intro {
      margin-bottom: 14px;
      color: var(--text-dim);
    }
    .types {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .type {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--bg-2);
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
    .note {
      margin-bottom: 12px;
      font-size: 12px;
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
      border-radius: 16px;
      background: var(--bg-1); // darker than its card: no outline needed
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
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  /** Query param: the crate this page was opened from (back goes there). */
  readonly crate = input<string>();

  protected readonly types = TYPES;
  /** The colors offered: the tile colors (themes.scss). */
  protected readonly colors = themeTileColors();
  protected readonly categories = computed(() => this.store.data().categories);
  protected readonly newName = signal('');
  protected readonly newType = signal<CategoryType>('select');
  private readonly usedColors = computed(() => this.categories().map((c) => c.color), { equal: sameList });
  /** Picking a swatch overrides the default until the used colors change (e.g. after Create). */
  protected readonly newColor = linkedSignal(() => nextColor(this.usedColors(), this.colors));

  constructor() {
    // Options are stored sorted; this catches libraries saved before that.
    this.store.update(sortAllOptions);
  }

  /** The <select> only offers TYPES values. */
  protected typeOf(value: string): CategoryType {
    return value as CategoryType;
  }
  protected typeLabel(type: CategoryType): string {
    return TYPES.find((t) => t.type === type)!.label;
  }
  private readonly usageMap = computed(() => optionUsage(this.store.data().tracks));
  protected usage(c: Category, option: string): number {
    return this.usageMap().get(usageKey(c.id, option)) ?? 0;
  }

  protected create(): void {
    const name = this.newName().trim();
    if (!name) return;
    const cat: Category = { id: crypto.randomUUID(), name, type: this.newType(), options: [], color: this.newColor() };
    this.store.update((d) => ({ ...d, categories: [...d.categories, cat] }));
    this.newName.set('');
  }

  protected patch(id: string, p: Partial<Category>): void {
    this.store.update((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  }

  protected async rename(c: Category): Promise<void> {
    const name = await this.dialogs.promptRename('category', c.name);
    if (name) this.patch(c.id, { name });
  }

  protected async remove(c: Category): Promise<void> {
    const d = this.store.data();
    const n = Object.values(d.tracks).filter((t) => valuesOf(t.values[c.id]).length).length;
    const ok = await this.dialogs.confirm({
      title: 'Delete category',
      message: `Delete "${c.name}"? ${n ? `Its values are removed from ${plural(n, 'track')}.` : 'No tracks use it.'}`,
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
    const name = await this.dialogs.prompt({
      title: 'Rename value',
      label: `New name for "${option}" (renamed on every track)`,
      value: option,
      okText: 'Rename',
    });
    if (name) this.store.update((d) => renameOption(d, c.id, option, name));
  }

  /** Unused: a plain confirm. In use: also offers to change it to another value on those tracks instead. */
  protected async removeOpt(c: Category, option: string): Promise<void> {
    const count = this.usage(c, option);
    if (!count) {
      const ok = await this.dialogs.confirm({
        title: 'Delete value',
        message: `Delete "${option}"? No tracks use it.`,
        okText: 'Delete',
        danger: true,
      });
      if (ok) this.store.update((d) => deleteOption(d, c.id, option));
      return;
    }
    const data: DeleteValueOptions = { value: option, count, others: c.options.filter((o) => o !== option) };
    const ref = this.dialog.open<string | undefined>(DeleteValueDialog, { data, panelClass: 'ekho-dialog' });
    const to = await firstValueFrom(ref.closed, { defaultValue: undefined });
    // renaming onto an existing value merges the two (see renameOption)
    if (to !== undefined) this.store.update((d) => (to ? renameOption(d, c.id, option, to) : deleteOption(d, c.id, option)));
  }
}
