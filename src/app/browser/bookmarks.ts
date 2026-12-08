import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { KeyClick } from '../core/key-click';
import { moveById } from '../core/order';
import { Reorder } from '../core/reorder';
import { SettingsStore } from '../core/settings-store';
import { BrowserTabs } from './browser-tabs';

/** Collapsible sidebar section. "+" bookmarks the active browser tab; click opens it in a new tab; drag to reorder. */
@Component({
  selector: 'ekho-bookmarks',
  imports: [KeyClick, Reorder],
  template: `
    <div class="head">
      <button type="button" class="toggle" [attr.aria-expanded]="open()" (click)="open.set(!open())">
        <span aria-hidden="true" class="icon">{{ open() ? 'expand_more' : 'chevron_right' }}</span>BOOKMARKS
      </button>
      <button
        type="button"
        class="act"
        [disabled]="!tabUrl() || !!saved()"
        [title]="saved() ? 'Already bookmarked' : tabUrl() ? 'Bookmark this tab' : 'Open a tab to bookmark it'"
        (click)="add()"
      >
        <span aria-hidden="true" class="icon" [class.filled]="saved()">{{ saved() ? 'bookmark' : 'add' }}</span>
      </button>
    </div>
    @if (open()) {
      @if (draft(); as d) {
        @if (!d.id) {
          <div class="row">
            <span aria-hidden="true" class="icon">bookmark_add</span>
            <input
              #field
              class="edit"
              aria-label="Bookmark name"
              [value]="d.name"
              spellcheck="false"
              (keydown.enter)="commit(field.value)"
              (keydown.escape)="draft.set(null)"
              (blur)="draft.set(null)"
            />
          </div>
        }
      }
      @for (b of bookmarks(); track b.id) {
        @if (draft()?.id === b.id) {
          <div class="row">
            <span aria-hidden="true" class="icon">bookmark</span>
            <input
              #field
              class="edit"
              aria-label="Bookmark name"
              [value]="b.name"
              spellcheck="false"
              (keydown.enter)="commit(field.value)"
              (keydown.escape)="draft.set(null)"
              (blur)="draft.set(null)"
            />
          </div>
        } @else {
          <div
            class="row"
            [class.current]="b.id === saved()?.id"
            role="button"
            ekhoKeyClick
            [title]="b.url"
            (click)="tabs.open(b.url)"
            [ekhoReorder]="b.id"
            (moved)="move($event, b.id)"
          >
            <span aria-hidden="true" class="icon" [class.filled]="b.id === saved()?.id">bookmark</span>
            <span class="name">{{ b.name }}</span>
            <button type="button" class="act" title="Rename" (click)="$event.stopPropagation(); draft.set({ id: b.id, url: b.url })">
              <span aria-hidden="true" class="icon">edit</span>
            </button>
            <button type="button" class="act" title="Remove" (click)="$event.stopPropagation(); remove(b.id)">
              <span aria-hidden="true" class="icon">close</span>
            </button>
          </div>
        }
      } @empty {
        @if (!draft()) {
          <div class="hint">Open a tab, then press + to bookmark it</div>
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 8px 8px 0;
      // Many bookmarks scroll here instead of squeezing the output list out of the sidebar.
      flex: 0 1 auto;
      min-height: 0;
      max-height: 40%;
      overflow-y: auto;
    }
    .head {
      display: flex;
      align-items: center;
      padding-right: 4px;
    }
    .toggle {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: 1;
      padding: 4px 8px;
      border: 0;
      background: none;
      color: var(--text-faint);
      font: inherit;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.14em;
      cursor: pointer;
      &:hover {
        color: var(--text);
      }
    }
    .row {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 28px;
      padding: 0 4px 0 12px;
      border-radius: 7px;
      color: var(--text-dim);
      cursor: pointer;
      &:hover,
      &:focus-within {
        background: var(--bg-3);
        color: var(--text);
        .act {
          visibility: visible;
        }
      }
      > .icon {
        font-size: 17px;
        color: var(--text-faint);
      }
      // The bookmark of the active tab, like the sidebar's current page.
      &.current {
        color: var(--select);
        > .icon {
          color: var(--select);
        }
      }
      .act {
        visibility: hidden;
      }
      // Inside the row: :host scrolls, so it clips an outline drawn outside the last row.
      &.drop-over {
        outline-offset: -2px;
      }
    }
    .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .edit {
      flex: 1;
      min-width: 0;
      height: 22px;
      padding: 0 6px;
      border: 1px solid var(--yellow);
      border-radius: 5px;
      background: var(--bg-0);
      color: var(--text);
      font: inherit;
      outline: none;
    }
    .act {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      color: var(--text-dim);
      cursor: pointer;
      .icon {
        font-size: 16px;
      }
      &:hover:not(:disabled) {
        background: var(--bg-3);
        color: var(--yellow);
      }
      &:disabled {
        opacity: 0.35;
        cursor: default;
      }
    }
    .hint {
      padding: 4px 12px;
      color: var(--text-faint);
      font-size: 12px;
      opacity: 0.8;
    }
  `,
})
export class Bookmarks {
  protected readonly tabs = inject(BrowserTabs);
  private readonly settings = inject(SettingsStore);
  protected readonly open = signal(false);
  protected readonly bookmarks = computed(() => this.settings.settings()?.bookmarks ?? []);
  protected readonly tabUrl = computed(() => this.tabs.current()?.url ?? '');
  /** The bookmark for the active tab's exact URL, if any (like a browser's star). */
  protected readonly saved = computed(() => this.bookmarks().find((b) => b.url === this.tabUrl()));
  /** Inline edit (the native tab view would cover a dialog): no id = new bookmark of `url`, else renaming that one. */
  protected readonly draft = signal<{ id?: string; name?: string; url: string } | null>(null);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    effect(() => {
      const el = this.field()?.nativeElement;
      el?.focus();
      el?.select();
    });
  }

  protected add(): void {
    const tab = this.tabs.current();
    if (tab?.url) {
      this.open.set(true);
      this.draft.set({ name: tab.title, url: tab.url });
    }
  }

  protected commit(raw: string): void {
    const d = this.draft();
    const name = raw.trim();
    this.draft.set(null);
    if (!d || !name) return;
    const list = this.bookmarks();
    const next = d.id ? list.map((x) => (x.id === d.id ? { ...x, name } : x)) : [...list, { id: crypto.randomUUID(), name, url: d.url }];
    void this.settings.set({ bookmarks: next });
  }

  /** Drag to reorder: bookmark `from` takes bookmark `to`'s place. */
  protected move(from: string, to: string): void {
    const next = moveById(this.bookmarks(), (b) => b.id, from, to);
    if (next) void this.settings.set({ bookmarks: next });
  }

  protected remove(id: string): void {
    void this.settings.set({ bookmarks: this.bookmarks().filter((x) => x.id !== id) });
  }
}
