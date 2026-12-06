import { Component, input, model, output } from '@angular/core';
import type { Category } from '../../../shared/data';
import { EMPTY, toggleValue, type Filters, type countValues } from './crate-filter';

export interface Facet {
  cat: Category;
  counts: ReturnType<typeof countValues>;
}

// ponytail: collapsed sections, by category id; kept while the app runs (all crates), not saved.
const COLLAPSED = new Set<string>();

/** The crate's filter side panel: a collapsible section per category used in the crate. */
@Component({
  selector: 'ekho-crate-filter-panel',
  host: { class: 'panel', role: 'complementary', 'aria-label': 'Filters' },
  template: `
    <div class="top">
      <span class="eyebrow">Filters</span>
      <button class="icon-btn" type="button" title="Close filters" (click)="closed.emit()">
        <span aria-hidden="true" class="icon">close</span>
      </button>
    </div>
    @for (f of facets(); track f.cat.id) {
      <details [open]="!collapsed.has(f.cat.id)" #sec (toggle)="remember(f.cat.id, sec.open)">
        <summary class="eyebrow">
          <span aria-hidden="true" class="icon chevron">expand_more</span><span class="dot" [style.background]="f.cat.color"></span
          >{{ f.cat.name }}
          @if (activeIn(f.cat.id); as n) {
            <span class="badge" title="Active filters in this category">{{ n }}</span>
          }
        </summary>
        @if (f.cat.type === 'text') {
          <input
            class="input"
            type="search"
            placeholder="Contains..."
            [value]="text(f.cat.id)"
            #contains
            (input)="setText(f.cat.id, contains.value)"
          />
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
      </details>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 240px;
      padding: 0 14px 12px;
      max-height: 100%;
      overflow-y: auto;
    }
    /* Stays at the top while the panel scrolls, so Close is always reachable. */
    .top {
      position: sticky;
      top: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 0 -6px 4px 0;
      padding: 8px 0 6px;
      background: var(--bg-2); // the panel's fill (styles.scss .panel)
      .icon-btn {
        width: 26px;
        height: 26px;
      }
    }
    details {
      margin-bottom: 10px;
      &[open] summary {
        margin-bottom: 6px;
      }
      &:not([open]) .chevron {
        transform: rotate(-90deg);
      }
    }
    summary {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      list-style: none;
      &::-webkit-details-marker {
        display: none;
      }
      &:hover {
        color: var(--text);
      }
      .badge {
        margin-left: auto;
      }
    }
    .chevron {
      margin: 0 -2px 0 -4px;
      font-size: 18px;
      transition: transform 0.12s;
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
        accent-color: var(--yellow);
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
  protected readonly collapsed = COLLAPSED;

  protected remember(catId: string, open: boolean): void {
    if (open) COLLAPSED.delete(catId);
    else COLLAPSED.add(catId);
  }
  /** Selected values (or 1 for a typed text filter): shown on the header, so a collapsed section still says it filters. */
  protected activeIn(catId: string): number {
    const f = this.filters()[catId];
    return Array.isArray(f) ? f.length : f?.trim() ? 1 : 0;
  }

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
