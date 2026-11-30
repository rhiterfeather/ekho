import { Component, input, model, output } from '@angular/core';
import type { Category } from '../../../shared/data';
import { EMPTY, toggleValue, type Filters, type countValues } from './crate-filter';

export interface Facet {
  cat: Category;
  counts: ReturnType<typeof countValues>;
}

/** The crate's filter side panel: a section per category used in the crate. */
@Component({
  selector: 'echo-crate-filter-panel',
  host: { class: 'panel', role: 'complementary', 'aria-label': 'Filters' },
  template: `
    <div class="top">
      <span class="eyebrow">Filters</span>
      <button class="icon-btn" type="button" title="Close filters" (click)="closed.emit()"><span class="icon">close</span></button>
    </div>
    @for (f of facets(); track f.cat.id) {
      <section>
        <h3 class="eyebrow"><span class="dot" [style.background]="f.cat.color"></span>{{ f.cat.name }}</h3>
        @if (f.cat.kind === 'text') {
          <input class="input" type="search" placeholder="Contains..." [value]="text(f.cat.id)" #contains (input)="setText(f.cat.id, contains.value)" />
        } @else {
          @for (v of f.counts.values; track v.value) {
            <label class="opt">
              <input type="checkbox" [checked]="isOn(f.cat.id, v.value)" (change)="toggle(f.cat.id, v.value)" />
              <span class="lbl">{{ v.value }}</span><span class="badge">{{ v.count }}</span>
            </label>
          }
          @if (f.counts.empty) {
            <label class="opt">
              <input type="checkbox" [checked]="isOn(f.cat.id, EMPTY)" (change)="toggle(f.cat.id, EMPTY)" />
              <span class="lbl faint">(empty)</span><span class="badge">{{ f.counts.empty }}</span>
            </label>
          }
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 240px;
      padding: 12px 14px;
      max-height: calc(100vh - 330px);
      overflow-y: auto;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: -4px -6px 8px 0;
      .icon-btn {
        width: 26px;
        height: 26px;
      }
    }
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
  `,
})
export class CrateFilterPanel {
  readonly facets = input.required<Facet[]>();
  readonly filters = model.required<Filters>();
  readonly closed = output<void>();

  protected readonly EMPTY = EMPTY;

  protected isOn(catId: string, value: string): boolean {
    const f = this.filters()[catId];
    return Array.isArray(f) && f.includes(value);
  }
  protected text(catId: string): string {
    const f = this.filters()[catId];
    return typeof f === 'string' ? f : '';
  }
  protected toggle(catId: string, value: string): void {
    this.filters.update((all) => toggleValue(all, catId, value));
  }
  protected setText(catId: string, value: string): void {
    this.filters.update((all) => ({ ...all, [catId]: value }));
  }
}
