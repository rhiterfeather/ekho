import { Dialog } from '@angular/cdk/dialog';
import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { NotifyService } from '../core/notify';
import { AddToDialog } from './add-to-dialog';
import { LibraryStore } from './library-store';
import type { TreeNode } from './library-tree';

type Kind = 'playlist' | 'soundboard';
const dirOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf('/'), 0));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

@Component({
  selector: 'echo-library-page',
  imports: [RouterLink, CdkContextMenuTrigger, CdkMenu, CdkMenuItem],
  template: `
    <div class="page">
      @if (target(); as t) {
        <div class="banner">
          <span class="icon">{{ t.kind === 'playlist' ? 'queue_music' : 'grid_view' }}</span>
          <span class="what">Adding to {{ t.kind }} <b>{{ t.name }}</b></span>
          <span class="count">{{ checked().size }} selected</span>
          <button class="btn" type="button" (click)="leave()">Cancel</button>
          <button class="btn primary" type="button" [disabled]="!checked().size" (click)="save()">Save</button>
        </div>
      } @else if (addTo()) {
        <div class="empty-state">
          <span class="icon">help</span>
          That playlist or soundboard no longer exists.
          <a class="btn" routerLink="/library">Back to the library</a>
        </div>
      }

      <div class="page-header">
        <h1>Library</h1>
        @if (lib.scan(); as scan) {
          <span class="root mono" [title]="scan.root">{{ scan.root }}</span>
        }
        @if (!addTo()) {
          <div class="actions">
            <button class="btn" type="button" (click)="newFolder(headerParent())"><span class="icon">create_new_folder</span>New folder</button>
            <button class="btn" type="button" (click)="lib.open('')"><span class="icon">folder_open</span>Open folder</button>
          </div>
        }
      </div>

      @if (!lib.scan()) {
        <div class="empty-state"><span class="icon">hourglass_top</span>Scanning the library…</div>
      } @else {
        @if (!lib.scan()!.files.length) {
          <div class="empty-state">
            <span class="icon">library_music</span>
            <p>Echo lists the audio files in your library folder.</p>
            <p>Put some mp3, wav, ogg, flac or m4a files in it (folders are fine), and they show up here.</p>
            <button class="btn" type="button" (click)="lib.open('')"><span class="icon">folder_open</span>Open folder</button>
          </div>
        }
        <div
          class="tree"
          tabindex="0"
          [class.drop-root]="dropTarget() === ''"
          [cdkContextMenuTriggerFor]="menu"
          [cdkContextMenuDisabled]="!!addTo()"
          (click)="onClick($event)"
          (dblclick)="onDblClick($event)"
          (contextmenu)="onContext($event)"
          (keydown)="onKey($event)"
          (dragstart)="onDragStart($event)"
          (dragover)="onDragOver($event)"
          (dragleave)="onDragLeave($event)"
          (drop)="onDrop($event)"
          (dragend)="endDrag()"
        >
          @for (n of lib.rows(); track n.path) {
            <div
              class="row"
              [attr.data-path]="n.path"
              [style.padding-left.px]="8 + n.depth * 20"
              [class.sel]="selected().has(n.path)"
              [class.drop]="dropTarget() === n.path"
              [class.off]="isOff(n)"
              [attr.draggable]="addTo() ? null : 'true'"
            >
              @if (n.isFolder) {
                <span class="icon chev">{{ lib.expanded().has(n.path) ? 'expand_more' : 'chevron_right' }}</span>
              } @else {
                <span class="chev-gap"></span>
              }
              @if (target()) {
                <span class="icon check" [class.on]="boxIcon(n) !== 'check_box_outline_blank'">{{ boxIcon(n) }}</span>
              }
              <span class="icon kind" [class.filled]="n.isFolder">{{ n.isFolder ? 'folder' : 'music_note' }}</span>
              <span class="name">{{ n.name }}</span>
              @if (n.isFolder) {
                <span class="badge">{{ n.leaves.length }}</span>
              } @else {
                <span class="ext">{{ n.ext }}</span>
              }
              @if (note(n); as text) {
                <span class="chip note">{{ text }}</span>
              }
            </div>
          }
          <div class="tail"></div>
        </div>
      }
    </div>

    <ng-template #menu>
      <div class="menu" cdkMenu>
        @if (selected().size) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="addDialog('playlist')">
            <span class="icon">queue_music</span>Add to playlist…
          </button>
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="addDialog('soundboard')">
            <span class="icon">grid_view</span>Add to soundboard…
          </button>
        }
        <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="newFolder(contextParent())">
          <span class="icon">create_new_folder</span>New folder
        </button>
        @if (selected().size === 1) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="rename()"><span class="icon">edit</span>Rename</button>
        }
        <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="reveal()">
          <span class="icon">folder_open</span>Show in Explorer
        </button>
        @if (singleFile(); as f) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="lib.open(f.path)">
            <span class="icon">open_in_new</span>Open in default player
          </button>
        }
        @if (selected().size) {
          <button class="menu-item danger" cdkMenuItem type="button" (cdkMenuItemTriggered)="trash()">
            <span class="icon">delete</span>Delete to Recycle Bin
          </button>
        }
      </div>
    </ng-template>
  `,
  styles: `
    .banner {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 18px;
      padding: 10px 14px;
      border: 1px solid var(--neon-magenta);
      border-radius: var(--radius);
      background: color-mix(in srgb, var(--neon-magenta) 10%, var(--bg-2));
      box-shadow: 0 0 16px color-mix(in srgb, var(--neon-magenta) 35%, transparent);
      .icon {
        color: var(--neon-magenta);
      }
      .what {
        flex: 1;
        b {
          font-weight: 600;
        }
      }
      .count {
        color: var(--text-dim);
        font-variant-numeric: tabular-nums;
      }
    }
    .root {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-faint);
      font-size: 12px;
    }
    .page-header h1 {
      flex: none;
    }
    .page-header .actions {
      margin-left: auto;
    }
    .tree {
      min-height: 280px;
      padding: 6px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg-1);
      outline: none;
      &.drop-root {
        border-color: var(--neon-cyan);
        box-shadow: var(--glow);
      }
    }
    .tail {
      height: 120px;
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
      &:hover {
        background: var(--bg-2);
      }
      &.sel {
        background: color-mix(in srgb, var(--neon-cyan) 14%, var(--bg-2));
        border-color: color-mix(in srgb, var(--neon-cyan) 45%, transparent);
      }
      &.drop {
        background: color-mix(in srgb, var(--neon-cyan) 22%, var(--bg-2));
        border-color: var(--neon-cyan);
        box-shadow: var(--glow);
      }
      &.off {
        opacity: 0.5;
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
          color: var(--neon-amber);
        }
      }
      .check {
        color: var(--text-faint);
        &.on {
          color: var(--neon-magenta);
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
      .note {
        --c: var(--neon-violet);
        margin-left: auto;
      }
    }
  `,
})
export class LibraryPage {
  /** Query param `addTo=playlist:<id>` or `soundboard:<id>` (add mode). */
  readonly addTo = input<string>();

  protected readonly lib = inject(LibraryStore);
  private readonly data = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  private readonly dialog = inject(Dialog);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly checked = signal<ReadonlySet<string>>(new Set());
  protected readonly dropTarget = signal<string | null>(null);
  /** Row that was right-clicked (null = empty area). */
  private readonly ctx = signal<string | null>(null);
  private anchor: string | null = null;
  private dragging: string[] = [];

  /** The playlist/soundboard being added to, with the paths it already holds. */
  protected readonly target = computed(() => {
    const v = this.addTo();
    const i = v?.indexOf(':') ?? -1;
    if (!v || i < 0) return null;
    const kind = v.slice(0, i), id = v.slice(i + 1);
    const d = this.data.data();
    if (kind === 'playlist') {
      const p = d.playlists.find((x) => x.id === id);
      return p ? { kind: 'playlist' as Kind, id, name: p.name, has: new Set(p.entries.map((e) => e.path)) } : null;
    }
    const b = kind === 'soundboard' ? d.soundboards.find((x) => x.id === id) : undefined;
    return b ? { kind: 'soundboard' as Kind, id, name: b.name, has: new Set(b.sounds.map((s) => s.path)) } : null;
  });

  /** Folder check state in add mode: -1 nothing pickable, 0 none, 1 some, 2 all. */
  private readonly folderState = computed(() => {
    const out = new Map<string, number>();
    if (!this.target()) return out;
    const checked = this.checked();
    for (const [path, n] of this.lib.tree().nodes) {
      if (!n.isFolder || !path) continue;
      let pick = 0, on = 0;
      for (const l of n.leaves) {
        if (!this.canPick(l)) continue;
        pick++;
        if (checked.has(l)) on++;
      }
      out.set(path, !pick ? -1 : !on ? 0 : on === pick ? 2 : 1);
    }
    return out;
  });

  protected readonly singleFile = computed(() => {
    const [only] = this.selected().size === 1 ? this.selected() : [];
    const n = only === undefined ? undefined : this.lib.tree().nodes.get(only);
    return n && !n.isFolder ? n : null;
  });

  constructor() {
    // Another target (or none): start from a clean selection.
    effect(() => {
      this.addTo();
      untracked(() => {
        this.checked.set(new Set());
        this.selected.set(new Set());
      });
    });
    // Forget selected items that no longer exist.
    effect(() => {
      const nodes = this.lib.tree().nodes;
      untracked(() => {
        const sel = this.selected();
        const keep = [...sel].filter((p) => nodes.has(p));
        if (keep.length !== sel.size) this.selected.set(new Set(keep));
      });
    });
  }

  // ---- rows ----

  private canPick(path: string): boolean {
    const t = this.target();
    return !!t && (t.kind === 'playlist' || !t.has.has(path));
  }

  protected isOff(n: TreeNode): boolean {
    return !!this.target() && (n.isFolder ? this.folderState().get(n.path) === -1 : !this.canPick(n.path));
  }

  protected boxIcon(n: TreeNode): string {
    const s = n.isFolder ? this.folderState().get(n.path) : this.checked().has(n.path) ? 2 : 0;
    return s === 2 ? 'check_box' : s === 1 ? 'indeterminate_check_box' : 'check_box_outline_blank';
  }

  protected note(n: TreeNode): string {
    const t = this.target();
    return t && !n.isFolder && t.has.has(n.path) ? (t.kind === 'playlist' ? 'In playlist' : 'On board') : '';
  }

  private nodeAt(e: Event): TreeNode | null {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-path]');
    return (el && this.lib.tree().nodes.get(el.dataset['path']!)) || null;
  }

  // ---- selection ----

  protected onClick(e: MouseEvent): void {
    const n = this.nodeAt(e);
    if (!n) return this.addTo() ? undefined : this.selected.set(new Set());
    if (n.isFolder && (e.target as HTMLElement).closest('.chev')) return this.lib.toggleExpanded(n.path);
    if (this.addTo()) return this.pick(n);
    if (e.shiftKey && this.anchor && this.lib.tree().nodes.has(this.anchor)) {
      const rows = this.lib.rows();
      const a = rows.findIndex((r) => r.path === this.anchor), b = rows.findIndex((r) => r.path === n.path);
      if (a >= 0 && b >= 0) {
        this.selected.set(new Set(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.path)));
        return;
      }
    }
    this.anchor = n.path;
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(this.selected());
      if (!next.delete(n.path)) next.add(n.path);
      this.selected.set(next);
    } else {
      this.selected.set(new Set([n.path]));
    }
  }

  protected onDblClick(e: MouseEvent): void {
    const n = this.nodeAt(e);
    if (!n || this.addTo()) return;
    if (n.isFolder) this.lib.toggleExpanded(n.path);
    else void this.lib.open(n.path);
  }

  /** Add mode: toggle a track, or check/uncheck everything in a folder. */
  private pick(n: TreeNode): void {
    const paths = (n.isFolder ? n.leaves : [n.path]).filter((p) => this.canPick(p));
    if (!paths.length) return;
    const next = new Set(this.checked());
    if (paths.every((p) => next.has(p))) paths.forEach((p) => next.delete(p));
    else paths.forEach((p) => next.add(p));
    this.checked.set(next);
  }

  protected onKey(e: KeyboardEvent): void {
    if (this.addTo()) return;
    if (e.key === 'F2') void this.rename();
    else if (e.key === 'Delete') void this.trash();
    else if (e.key === 'a' && e.ctrlKey) {
      e.preventDefault();
      this.selected.set(new Set(this.lib.rows().map((r) => r.path)));
    }
  }

  // ---- context menu ----

  protected onContext(e: MouseEvent): void {
    if (this.addTo()) return;
    const n = this.nodeAt(e);
    this.ctx.set(n?.path ?? null);
    if (!n) this.selected.set(new Set());
    else if (!this.selected().has(n.path)) {
      this.selected.set(new Set([n.path]));
      this.anchor = n.path;
    }
  }

  private parentOf(path: string | null): string {
    const n = path === null ? undefined : this.lib.tree().nodes.get(path);
    return !n ? '' : n.isFolder ? n.path : dirOf(n.path);
  }

  protected contextParent(): string {
    return this.parentOf(this.ctx());
  }

  protected headerParent(): string {
    return this.selected().size === 1 ? this.parentOf([...this.selected()][0]) : '';
  }

  // ---- operations ----

  protected async newFolder(parent: string): Promise<void> {
    const name = await this.dialogs.prompt({ title: 'New folder', label: parent ? `Inside ${parent}` : 'Inside the library folder', okText: 'Create' });
    if (!name) return;
    const path = parent ? `${parent}/${name}` : name;
    if (!(await this.lib.mkdir(path))) return;
    if (parent) this.lib.toggleExpanded(parent, true);
    this.selected.set(new Set([path]));
    this.anchor = path;
  }

  protected async rename(): Promise<void> {
    const path = this.selected().size === 1 ? [...this.selected()][0] : null;
    const n = path === null ? undefined : this.lib.tree().nodes.get(path);
    if (!path || !n) return;
    const name = await this.dialogs.prompt({ title: n.isFolder ? 'Rename folder' : 'Rename track', label: n.isFolder ? 'Folder name' : 'Name (the extension stays)', value: n.name, okText: 'Rename' });
    if (!name || name === n.name) return;
    const to = await this.lib.rename(path, name);
    if (to) {
      this.selected.set(new Set([to]));
      this.anchor = to;
    }
  }

  protected reveal(): void {
    void this.lib.reveal(this.selected().size === 1 ? [...this.selected()][0] : '');
  }

  protected async trash(): Promise<void> {
    const paths = [...this.selected()];
    if (!paths.length) return;
    const d = this.data.data();
    const used = new Set([...d.playlists.flatMap((p) => p.entries.map((e) => e.path)), ...d.soundboards.flatMap((b) => b.sounds.map((s) => s.path))]);
    const files = this.lib.filesUnder(paths);
    const inUse = files.filter((f) => used.has(f)).length;
    const what = paths.length === 1 ? `"${this.lib.tree().nodes.get(paths[0])?.name ?? paths[0]}"` : `${paths.length} items`;
    const ok = await this.dialogs.confirm({
      title: 'Delete to Recycle Bin',
      message:
        `Move ${what} (${plural(files.length, 'audio file')}) to the Recycle Bin?` +
        (inUse ? ` ${inUse} of the selected ${inUse === 1 ? 'track is' : 'tracks are'} used in playlists or soundboards and will show as missing.` : ''),
      okText: 'Delete',
      danger: true,
    });
    if (ok && (await this.lib.trash(paths))) this.selected.set(new Set());
  }

  // ---- add to playlist / soundboard ----

  protected async addDialog(kind: Kind): Promise<void> {
    const paths = this.lib.filesUnder(this.selected());
    if (!paths.length) return void this.notify.info('There are no audio files in the selection');
    const ref = this.dialog.open<string | undefined>(AddToDialog, { data: { kind, count: paths.length }, panelClass: 'echo-dialog' });
    const id = await firstValueFrom(ref.closed, { defaultValue: undefined });
    const d = this.data.data();
    const found = id ? (kind === 'playlist' ? d.playlists : d.soundboards).find((x) => x.id === id) : undefined;
    if (found) this.addPaths({ kind, id: found.id, name: found.name }, paths);
  }

  private addPaths(t: { kind: Kind; id: string; name: string }, paths: string[]): void {
    if (t.kind === 'playlist') {
      this.data.addToPlaylist(t.id, paths);
      this.notify.info(`Added ${plural(paths.length, 'track')} to ${t.name}`);
      return;
    }
    const have = new Set(this.data.data().soundboards.find((b) => b.id === t.id)?.sounds.map((s) => s.path));
    const fresh = paths.filter((p) => !have.has(p));
    const dup = paths.length - fresh.length;
    this.data.addToSoundboard(t.id, fresh);
    this.notify.info(
      fresh.length
        ? `Added ${plural(fresh.length, 'sound')} to ${t.name}` + (dup ? ` (${dup} ${dup === 1 ? 'was' : 'were'} already on the board)` : '')
        : `Nothing added: ${dup === 1 ? 'that sound was' : `all ${dup} sounds were`} already on ${t.name}`,
    );
  }

  // ---- add mode ----

  protected save(): void {
    const t = this.target();
    if (!t) return;
    this.addPaths(t, this.lib.filesUnder(this.checked()));
    this.leave();
  }

  protected leave(): void {
    const t = this.target();
    void this.router.navigate(t ? [t.kind === 'playlist' ? '/playlists' : '/soundboards', t.id] : ['/library']);
  }

  // ---- drag and drop (move) ----

  protected onDragStart(e: DragEvent): void {
    const n = this.nodeAt(e);
    if (!n || this.addTo()) return e.preventDefault();
    if (!this.selected().has(n.path)) this.selected.set(new Set([n.path]));
    this.dragging = [...this.selected()];
    e.dataTransfer?.setData('text/plain', this.dragging.join('\n'));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  /** The folder a drop here would go into ('' = library root), or null when it is not allowed. */
  private dropDest(e: Event): string | null {
    if (!this.dragging.length) return null;
    const n = this.nodeAt(e);
    const dest = n ? this.parentOf(n.path) : '';
    const bad = this.dragging.some((p) => dest === p || dest.startsWith(p + '/'));
    return bad || this.dragging.every((p) => dirOf(p) === dest) ? null : dest;
  }

  protected onDragOver(e: DragEvent): void {
    const dest = this.dropDest(e);
    this.dropTarget.set(dest);
    if (dest === null) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  }

  protected onDragLeave(e: DragEvent): void {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) this.dropTarget.set(null);
  }

  protected async onDrop(e: DragEvent): Promise<void> {
    const dest = this.dropDest(e);
    const paths = this.dragging;
    this.endDrag();
    if (dest === null) return;
    e.preventDefault();
    const moved = await this.lib.move(paths, dest);
    if (!moved) return;
    if (dest) this.lib.toggleExpanded(dest, true);
    this.selected.set(new Set(moved));
  }

  protected endDrag(): void {
    this.dragging = [];
    this.dropTarget.set(null);
  }
}
