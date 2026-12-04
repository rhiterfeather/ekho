import { Component, ElementRef, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { plural } from '../core/plural';
import { LibraryStore } from './library-store';
import { canMoveTo, dirOf, visibleRows, type TreeNode } from './library-tree';

/**
 * One folder of the library as an expandable tree (an ARIA tree: one Tab stop, arrows move, Right/Left open and
 * close folders, Home/End, Enter opens, Space selects; Shift extends, Ctrl adds). Selects for the page's context
 * menu, and drags the selection into another folder.
 * Add mode (`checked` set): rows show checkboxes, a click or Space picks a track or a whole folder, nothing drags.
 */
@Component({
  selector: 'ekho-library-tree',
  host: {
    role: 'tree',
    'aria-label': 'Library',
    '[attr.aria-multiselectable]': 'checked() ? null : true',
    '[class.drop-root]': 'dropTarget() === root().path',
    '(click)': 'click($event)',
    '(dblclick)': 'dblclick($event)',
    '(contextmenu)': 'contextmenu($event)',
    '(keydown)': 'key($event)',
    '(focusin)': 'focusin($event)',
    '(dragstart)': 'dragstart($event)',
    '(dragover)': 'dragover($event)',
    '(dragleave)': 'dragleave($event)',
    '(drop)': 'drop($event)',
    '(dragend)': 'endDrag()',
  },
  template: `
    @for (n of rows(); track n.path) {
      <div
        class="row"
        role="treeitem"
        [attr.data-path]="n.path"
        [attr.tabindex]="n.path === tabStop() ? 0 : -1"
        [attr.aria-level]="n.depth - root().depth"
        [attr.aria-expanded]="n.isFolder ? lib.expanded().has(n.path) : null"
        [attr.aria-selected]="checked() ? null : selected().has(n.path)"
        [attr.aria-checked]="checked() ? ariaChecked(n) : null"
        [style.padding-left.px]="8 + (n.depth - root().depth) * 20"
        [class.sel]="selected().has(n.path)"
        [class.drop]="dropTarget() === n.path"
        [attr.draggable]="checked() ? null : 'true'"
      >
        @if (n.isFolder) {
          <span aria-hidden="true" class="icon chev">{{ lib.expanded().has(n.path) ? 'expand_more' : 'chevron_right' }}</span>
        } @else {
          <span class="chev-gap"></span>
        }
        @if (checked()) {
          <span aria-hidden="true" class="icon check" [class.on]="boxIcon(n) !== 'check_box_outline_blank'">{{ boxIcon(n) }}</span>
        }
        <span aria-hidden="true" class="icon kind" [class.filled]="n.isFolder">{{ n.isFolder ? 'folder' : 'music_note' }}</span>
        <span class="name">{{ n.name }}</span>
        @if (n.isFolder) {
          <span class="badge">{{ n.leaves.length }}</span>
        } @else {
          <span class="ext">{{ n.ext }}</span>
        }
        @if (!n.isFolder && lib.membership().get(n.path); as m) {
          <span class="member">
            @if (m.playlists.length) {
              <span
                role="img"
                [attr.aria-label]="inList(m.playlists, 'playlist')"
                [title]="
                  m.playlists.join(
                    '
'
                  )
                "
                ><span aria-hidden="true" class="icon">queue_music</span>{{ m.playlists.length }}</span
              >
            }
            @if (m.boards.length) {
              <span
                role="img"
                [attr.aria-label]="inList(m.boards, 'soundboard')"
                [title]="
                  m.boards.join(
                    '
'
                  )
                "
                ><span aria-hidden="true" class="icon">grid_view</span>{{ m.boards.length }}</span
              >
            }
            @if (m.crates.length) {
              <span
                role="img"
                [attr.aria-label]="inList(m.crates, 'crate')"
                [title]="
                  m.crates.join(
                    '
'
                  )
                "
                ><span aria-hidden="true" class="icon">inventory_2</span>{{ m.crates.length }}</span
              >
            }
          </span>
        }
      </div>
    }
    @if (root().path && !rows().length) {
      <div class="hint">This folder has no audio files.</div>
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 6px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      // Thin muted separators: a 1px line after every 32px row. Relies on rows being exactly 32px high.
      background-color: var(--bg-1);
      background-image: repeating-linear-gradient(
        to bottom,
        transparent 0 32px,
        color-mix(in srgb, var(--border) 80%, transparent) 32px 33px
      );
      background-origin: content-box;
      background-repeat: no-repeat; // the gradient already fills the content box; no stray lines in the padding
      &.drop-root {
        border-color: var(--yellow);
      }
    }
    .hint {
      padding: 14px;
      color: var(--text-faint);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 32px;
      padding-right: 12px;
      border: 1px solid transparent;
      border-radius: 6px;
      cursor: default;
      content-visibility: auto;
      contain-intrinsic-size: auto 32px;
      margin-bottom: 1px; // the gap holds the separator line drawn by the host, so highlights never include it
      &:last-child {
        margin-bottom: 0;
      }
      &:hover {
        background: var(--bg-2);
      }
      &:focus-visible {
        outline-offset: -2px; // inside the row: the separators stay visible
      }
      &.sel {
        background: var(--bg-3);
        border-color: color-mix(in srgb, var(--select) 45%, transparent);
      }
      &.drop {
        background: color-mix(in srgb, var(--yellow) 22%, var(--bg-2));
        border-color: var(--yellow);
      }
      .chev {
        color: var(--text-dim);
        cursor: pointer;
      }
      .chev-gap {
        width: 20px;
        flex: none;
      }
      .kind {
        color: var(--text-dim);
        font-size: 18px;
        &.filled {
          color: var(--gold);
        }
      }
      .check {
        color: var(--text-faint);
        &.on {
          color: var(--orange);
        }
      }
      .name {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ext {
        color: var(--text-faint);
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .member {
        display: flex;
        gap: 10px;
        margin-left: auto;
        color: var(--text-dim);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        > span {
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .icon {
          font-size: 16px;
        }
      }
    }
  `,
})
export class LibraryTreeView {
  /** The folder shown ('' path = the library root); its contents are the top level. */
  readonly root = input.required<TreeNode>();
  /** Add mode: the checked tracks. Null otherwise. */
  readonly checked = input<ReadonlySet<string> | null>(null);
  readonly selected = model.required<ReadonlySet<string>>();
  /** Enter or double-click on a row. */
  readonly opened = output<TreeNode>();
  /** Add mode: a click or Space on a row (a track, or a folder's tracks). */
  readonly picked = output<TreeNode>();
  /** Right-click (or the context-menu key): the row's path, null for the empty area. Selection is already adjusted. */
  readonly context = output<string | null>();
  /** F2 and Delete on the selection. */
  readonly rename = output<void>();
  readonly trash = output<void>();

  protected readonly lib = inject(LibraryStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly rows = computed(() => visibleRows(this.root(), this.lib.expanded()));
  protected readonly dropTarget = signal<string | null>(null);
  /** The row keys go to; the tree's one Tab stop. */
  private readonly focused = signal<string | null>(null);
  protected readonly tabStop = computed(() => {
    const rows = this.rows(),
      f = this.focused();
    return rows.some((r) => r.path === f) ? f : (rows[0]?.path ?? null);
  });
  /** Where Shift-click and Shift-arrows extend from. */
  private anchor: string | null = null;
  /** The selection this tree set last; any other value came from the page. */
  private own: ReadonlySet<string> | null = null;

  /** Folder check state in add mode: 0 none, 1 some, 2 all. */
  private readonly folderState = computed(() => {
    const out = new Map<string, number>();
    const checked = this.checked();
    if (!checked) return out;
    for (const [path, n] of this.lib.tree().nodes) {
      if (!n.isFolder || !path) continue;
      const on = n.leaves.filter((l) => checked.has(l)).length;
      out.set(path, !on ? 0 : on === n.leaves.length ? 2 : 1);
    }
    return out;
  });

  constructor() {
    // The page selected one item (a new folder, a renamed one): extend from it, and keys go there.
    effect(() => {
      const sel = this.selected();
      if (sel !== this.own && sel.size === 1) {
        const [only] = sel;
        untracked(() => {
          this.anchor = only;
          this.focused.set(only);
        });
      }
    });
  }

  private state(n: TreeNode): number {
    return n.isFolder ? (this.folderState().get(n.path) ?? 0) : this.checked()?.has(n.path) ? 2 : 0;
  }

  protected boxIcon(n: TreeNode): string {
    const s = this.state(n);
    return s === 2 ? 'check_box' : s === 1 ? 'indeterminate_check_box' : 'check_box_outline_blank';
  }

  protected ariaChecked(n: TreeNode): string {
    const s = this.state(n);
    return s === 2 ? 'true' : s === 1 ? 'mixed' : 'false';
  }

  /** Spoken name of a usage badge ("In 2 playlists"); its tooltip, read as the description, lists them. */
  protected inList(names: string[], noun: string): string {
    return `In ${plural(names.length, noun)}`;
  }

  private nodeAt(e: Event): TreeNode | null {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-path]');
    return (el && this.lib.tree().nodes.get(el.dataset['path']!)) || null;
  }

  // ---- mouse ----

  protected click(e: MouseEvent): void {
    const n = this.nodeAt(e);
    if (!n) return this.checked() ? undefined : this.select(new Set());
    this.focused.set(n.path);
    if (n.isFolder && (e.target as HTMLElement).closest('.chev')) return this.lib.toggleExpanded(n.path);
    if (this.checked()) return this.picked.emit(n);
    if (e.shiftKey && this.extendTo(n.path)) return;
    if (e.ctrlKey || e.metaKey) this.toggle(n.path);
    else this.selectOnly(n.path);
  }

  protected dblclick(e: MouseEvent): void {
    const n = this.nodeAt(e);
    if (n && !(e.target as HTMLElement).closest('.chev')) this.opened.emit(n);
  }

  protected contextmenu(e: MouseEvent): void {
    if (this.checked()) return;
    const n = this.nodeAt(e);
    if (!n) this.select(new Set());
    else if (!this.selected().has(n.path)) this.selectOnly(n.path);
    this.context.emit(n?.path ?? null);
  }

  // ---- selection ----

  private select(s: ReadonlySet<string>): void {
    this.own = s;
    this.selected.set(s);
  }

  private selectOnly(path: string): void {
    this.anchor = path;
    this.select(new Set([path]));
  }

  private toggle(path: string): void {
    this.anchor = path;
    const next = new Set(this.selected());
    if (!next.delete(path)) next.add(path);
    this.select(next);
  }

  /** Selects the rows from the anchor to `path`; false when there is no usable anchor. */
  private extendTo(path: string): boolean {
    const rows = this.rows();
    const a = rows.findIndex((r) => r.path === this.anchor),
      b = rows.findIndex((r) => r.path === path);
    if (a < 0 || b < 0) return false;
    this.select(new Set(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.path)));
    return true;
  }

  // ---- keyboard ----

  /** Whatever focused a row (Tab, a click, a screen reader), keys act on it and Tab comes back to it. */
  protected focusin(e: FocusEvent): void {
    const n = this.nodeAt(e);
    if (n) this.focused.set(n.path);
  }

  protected key(e: KeyboardEvent): void {
    const rows = this.rows();
    const at = this.nodeAt(e)?.path ?? this.tabStop(); // the focused row: keydown targets it
    const i = rows.findIndex((r) => r.path === at);
    const n = rows[i];
    const adding = !!this.checked();
    const expanded = !!n && this.lib.expanded().has(n.path);
    const moveTo = (j: number) => {
      const t = rows[Math.max(0, Math.min(rows.length - 1, j))];
      if (!t) return;
      this.focusRow(t.path);
      if (adding || e.ctrlKey || e.metaKey) return; // add mode and Ctrl move the focus only
      if (!e.shiftKey || !this.extendTo(t.path)) this.selectOnly(t.path);
    };
    switch (e.key) {
      case 'ArrowDown':
        moveTo(i + 1);
        break;
      case 'ArrowUp':
        moveTo(i - 1);
        break;
      case 'Home':
        moveTo(0);
        break;
      case 'End':
        moveTo(rows.length - 1);
        break;
      case 'ArrowRight':
        if (n?.isFolder && !expanded) this.lib.toggleExpanded(n.path, true);
        else if (n?.isFolder && n.children.length) moveTo(i + 1);
        break;
      case 'ArrowLeft':
        if (n?.isFolder && expanded) this.lib.toggleExpanded(n.path, false);
        else if (n && n.depth > this.root().depth + 1) moveTo(rows.findIndex((r) => r.path === dirOf(n.path)));
        break;
      case 'Enter':
        if (n) this.opened.emit(n);
        break;
      case ' ':
        if (!n) break;
        if (adding) this.picked.emit(n);
        else if (e.ctrlKey || e.metaKey) this.toggle(n.path);
        else this.selectOnly(n.path);
        break;
      case 'F2':
        if (!adding) this.rename.emit();
        break;
      case 'Delete':
        if (!adding) this.trash.emit();
        break;
      case 'a':
        if (!e.ctrlKey || adding) return;
        this.select(new Set(rows.map((r) => r.path)));
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  private focusRow(path: string): void {
    this.focused.set(path);
    this.host.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)?.focus();
  }

  // ---- drag to move ----

  protected dragstart(e: DragEvent): void {
    const n = this.nodeAt(e);
    if (!n || this.checked()) return e.preventDefault();
    if (!this.selected().has(n.path)) this.selectOnly(n.path);
    this.lib.dragging = [...this.selected()];
    e.dataTransfer?.setData('text/plain', this.lib.dragging.join('\n'));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  /** The folder a drop here would go into ('' = library root), or null when it is not allowed. */
  private dropDest(e: Event): string | null {
    const n = this.nodeAt(e);
    const dest = !n ? this.root().path : n.isFolder ? n.path : dirOf(n.path);
    return canMoveTo(this.lib.dragging, dest) ? dest : null;
  }

  protected dragover(e: DragEvent): void {
    const dest = this.dropDest(e);
    this.dropTarget.set(dest);
    if (dest === null) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  }

  protected dragleave(e: DragEvent): void {
    if (!this.host.contains(e.relatedTarget as Node | null)) this.dropTarget.set(null);
  }

  protected async drop(e: DragEvent): Promise<void> {
    const dest = this.dropDest(e);
    const paths = this.lib.dragging;
    this.endDrag();
    if (dest === null) return;
    e.preventDefault();
    const moved = await this.lib.move(paths, dest);
    if (!moved) return;
    if (dest) this.lib.toggleExpanded(dest, true);
    this.select(new Set(moved));
    // The moved items under their new paths: extend from the first, and keys go there.
    this.anchor = moved[0] ?? null;
    if (moved[0]) this.focused.set(moved[0]);
  }

  protected endDrag(): void {
    this.lib.dragging = [];
    this.dropTarget.set(null);
  }
}
