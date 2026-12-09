import { Dialog } from '@angular/cdk/dialog';
import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { NotifyService } from '../core/notify';
import { plural } from '../core/plural';
import { Reveal } from '../core/reveal';
import { ADD_KINDS, AddToDialog, type AddKind as Kind } from './add-to-dialog';
import { LibraryStore } from './library-store';
import { pickDiff, pickSummary } from './library-pick';
import { canMoveTo, dirOf, type TreeNode } from './library-tree';
import { LibraryTreeView } from './library-tree-view';

/**
 * The library folder: browse it (library-tree-view.ts), manage files (context menu: new folder, rename, delete,
 * move by dragging), and add tracks to playlists, soundboards and crates. With `?addTo=kind:id` it is add mode:
 * check what the target should hold, then Save.
 */
@Component({
  selector: 'ekho-library-page',
  imports: [RouterLink, CdkContextMenuTrigger, CdkMenu, CdkMenuItem, LibraryTreeView],
  template: `
    <div class="page">
      @if (target(); as t) {
        <div class="banner">
          <span aria-hidden="true" class="icon">{{ t.icon }}</span>
          <span class="what"
            >Adding to {{ t.kind }} <b>{{ t.name }}</b></span
          >
          <span class="count">+{{ diff().add.length }} −{{ diff().remove.length }}</span>
          <button class="btn" type="button" (click)="leave()">Cancel</button>
          <button class="btn primary" type="button" [disabled]="!diff().add.length && !diff().remove.length" (click)="save()">Save</button>
        </div>
      } @else if (addTo()) {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">help</span>
          That playlist, soundboard or crate no longer exists.
          <a class="btn" routerLink="/library">Back to the library</a>
        </div>
      }

      <div class="page-header">
        @if (cwd()) {
          <button class="icon-btn" type="button" title="Back" (click)="go(dirOf(cwd()))">
            <span aria-hidden="true" class="icon">arrow_back</span>
          </button>
        }
        <h1>{{ cwd() ? cwdNode()?.name : 'Library' }}</h1>
        @if (!cwd() && lib.scan(); as scan) {
          <span class="root mono" [title]="scan.root">{{ scan.root }}</span>
        }
        @if (!addTo()) {
          <div class="actions">
            <button class="btn" type="button" (click)="newFolder(headerParent())">
              <span aria-hidden="true" class="icon">create_new_folder</span>New folder
            </button>
            <button class="btn" type="button" (click)="lib.open(cwd())">
              <span aria-hidden="true" class="icon">folder_open</span>Open in Explorer
            </button>
          </div>
        }
      </div>
      @if (cwd()) {
        <nav class="crumbs" aria-label="Folder">
          @for (c of crumbs(); track c.path; let last = $last) {
            @if (last) {
              <span class="here" aria-current="page">{{ c.name }}</span>
            } @else {
              <button
                type="button"
                class="crumb"
                [class.drop]="crumbDrop() === c.path"
                (click)="go(c.path)"
                (dragover)="crumbOver($event, c.path)"
                (dragleave)="crumbDrop.set(null)"
                (drop)="crumbDropped($event, c.path)"
              >
                {{ c.name }}
              </button>
              <span aria-hidden="true" class="icon sep">chevron_right</span>
            }
          }
        </nav>
      }

      @if (!lib.scan()) {
        <div class="empty-state"><span aria-hidden="true" class="icon">hourglass_top</span>Scanning the library…</div>
      } @else {
        @if (!lib.scan()!.files.length) {
          <div class="empty-state">
            <span aria-hidden="true" class="icon">library_music</span>
            <p>Your library is empty.</p>
            <p>Add mp3, wav, ogg, flac or m4a files to your library folder. Subfolders work too.</p>
            <button class="btn" type="button" (click)="lib.open('')">
              <span aria-hidden="true" class="icon">folder_open</span>Open in Explorer
            </button>
          </div>
        }
        @if (cwdNode(); as root) {
          <ekho-library-tree
            [root]="root"
            [checked]="addTo() ? checked() : null"
            [(selected)]="selected"
            [cdkContextMenuTriggerFor]="menu"
            [cdkContextMenuDisabled]="!!addTo()"
            (opened)="open($event)"
            (picked)="pick($event)"
            (context)="ctx.set($event)"
            (rename)="rename()"
            (trash)="trash()"
          />
        }
      }
    </div>

    <ng-template #menu>
      <div class="menu" cdkMenu>
        @if (selected().size) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="addDialog('playlist')">
            <span aria-hidden="true" class="icon">queue_music</span>Add to playlist…
          </button>
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="addDialog('soundboard')">
            <span aria-hidden="true" class="icon">grid_view</span>Add to soundboard…
          </button>
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="addDialog('crate')">
            <span aria-hidden="true" class="icon">inventory_2</span>Add to crate…
          </button>
        }
        <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="newFolder(parentOf(ctx()))">
          <span aria-hidden="true" class="icon">create_new_folder</span>New folder
        </button>
        @if (selected().size === 1) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="rename()">
            <span aria-hidden="true" class="icon">edit</span>Rename
          </button>
        }
        <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="reveal()">
          <span aria-hidden="true" class="icon">folder_open</span>Show in Explorer
        </button>
        @if (singleFile(); as f) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="lib.open(f.path)">
            <span aria-hidden="true" class="icon">open_in_new</span>Open in default player
          </button>
        }
        @if (selected().size) {
          <button class="menu-item danger" cdkMenuItem type="button" (cdkMenuItemTriggered)="trash()">
            <span aria-hidden="true" class="icon">delete</span>Delete to Recycle Bin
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
      border: 1px solid var(--orange);
      border-radius: var(--radius);
      background: color-mix(in srgb, var(--orange) 10%, var(--bg-2));
      .icon {
        color: var(--orange);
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
    .crumbs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px;
      margin: -8px 0 12px;
      color: var(--text-dim);
      .crumb {
        padding: 2px 6px;
        border: 1px solid transparent;
        border-radius: 6px;
        background: none;
        color: var(--text-dim);
        cursor: pointer;
        &:hover {
          color: var(--text);
        }
        &.drop {
          border-color: var(--yellow);
        }
      }
      .here {
        padding: 2px 6px;
        color: var(--text);
      }
      .sep {
        font-size: 16px;
        color: var(--text-faint);
      }
    }
  `,
})
export class LibraryPage {
  /** Query param `addTo=playlist:<id>`, `soundboard:<id>` or `crate:<id>` (add mode). */
  readonly addTo = input<string>();
  /** Query param `dir`: the folder being shown (library-relative; absent = root). */
  readonly dir = input<string>();
  protected readonly dirOf = dirOf;

  protected readonly lib = inject(LibraryStore);
  private readonly data = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  private readonly dialog = inject(Dialog);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);

  /** Cleared on another target or folder (add-mode checks stay); items that no longer exist drop out. */
  protected readonly selected = linkedSignal<{ addTo?: string; cwd: string; nodes: ReadonlyMap<string, TreeNode> }, ReadonlySet<string>>({
    source: () => ({ addTo: this.addTo(), cwd: this.cwd(), nodes: this.lib.tree().nodes }),
    computation: (now, prev) => {
      if (!prev || now.addTo !== prev.source.addTo || now.cwd !== prev.source.cwd) return new Set();
      const keep = [...prev.value].filter((p) => now.nodes.has(p));
      return keep.length === prev.value.size ? prev.value : new Set(keep);
    },
  });
  /**
   * Add mode: the paths the user checked or unchecked, relative to what the target holds (cleared on another target).
   * Not a copy of the target: a track it holds can be re-linked to a new path while picking (moved outside Ekho), and
   * must stay checked.
   */
  private readonly toggled = linkedSignal<string | undefined, ReadonlySet<string>>({ source: this.addTo, computation: () => new Set() });
  /** Add mode: the tracks the target should hold. */
  protected readonly checked = computed<ReadonlySet<string>>(() => {
    const out = new Set(this.target()?.has);
    for (const p of this.toggled()) if (!out.delete(p)) out.add(p);
    return out;
  });
  protected readonly crumbDrop = signal<string | null>(null);
  /** Row that was right-clicked (null = empty area). */
  protected readonly ctx = signal<string | null>(null);

  /** The folder shown: `dir`, or its nearest existing ancestor ('' = root). */
  protected readonly cwd = computed(() => {
    const nodes = this.lib.tree().nodes;
    let d = this.lib.scan() ? (this.dir() ?? '') : '';
    while (d && !nodes.get(d)?.isFolder) d = dirOf(d);
    return d;
  });
  protected readonly cwdNode = computed(() => this.lib.tree().nodes.get(this.cwd()));
  protected readonly crumbs = computed(() => {
    const out = [{ path: '', name: 'Library' }];
    let p = '';
    for (const part of this.cwd().split('/').filter(Boolean)) out.push({ path: (p = p ? `${p}/${part}` : part), name: part });
    return out;
  });

  /** The playlist/soundboard/crate being added to, with the paths it already holds. */
  protected readonly target = computed(() => {
    const v = this.addTo();
    const i = v?.indexOf(':') ?? -1;
    if (!v || i < 0) return null;
    const kind = v.slice(0, i) as Kind,
      id = v.slice(i + 1);
    const k = Object.hasOwn(ADD_KINDS, kind) ? ADD_KINDS[kind] : undefined;
    const found = k?.list(this.data.data()).find((x) => x.id === id);
    return k && found ? { kind, id, name: found.name, icon: k.icon, has: new Set(found.paths) } : null;
  });

  /** Add mode: the change Save would make. */
  protected readonly diff = computed(() => {
    const t = this.target();
    const checked = this.checked();
    return t ? pickDiff(t.has, checked, this.lib.filesUnder(checked)) : { add: [], remove: [] };
  });

  protected readonly singleFile = computed(() => {
    const [only] = this.selected().size === 1 ? this.selected() : [];
    const n = only === undefined ? undefined : this.lib.tree().nodes.get(only);
    return n && !n.isFolder ? n : null;
  });

  constructor() {
    // "Show in library": select the file being revealed.
    const revealing = inject(Reveal).target;
    effect(() => {
      const path = revealing();
      if (path && this.lib.tree().nodes.has(path)) untracked(() => this.selected.set(new Set([path])));
    });
    // The folder in the URL is gone: show (and link to) its nearest existing ancestor.
    effect(() => {
      const cwd = this.cwd(),
        dir = this.dir() ?? '';
      if (this.lib.scan() && cwd !== dir) untracked(() => this.go(cwd, true));
    });
  }

  /** Shows a folder ('' = library root), keeping the add-mode target in the URL. */
  protected go(dir: string, replace = false): void {
    void this.router.navigate(['/library'], { queryParams: { dir: dir || null }, queryParamsHandling: 'merge', replaceUrl: replace });
  }

  /** Enter or double-click: a folder opens in the page, a track in the default player (not in add mode). */
  protected open(n: TreeNode): void {
    if (n.isFolder) this.go(n.path);
    else if (!this.addTo()) void this.lib.open(n.path);
  }

  /** Add mode: toggle a track, or check/uncheck everything in a folder. */
  protected pick(n: TreeNode): void {
    const paths = n.isFolder ? n.leaves : [n.path];
    if (!paths.length) return;
    const next = new Set(this.checked());
    if (paths.every((p) => next.has(p))) paths.forEach((p) => next.delete(p));
    else paths.forEach((p) => next.add(p));
    const has = this.target()?.has ?? new Set<string>();
    this.toggled.set(new Set([...next, ...has].filter((p) => next.has(p) !== has.has(p))));
  }

  /** The folder a new folder goes into: the item's own folder, or the shown one. */
  protected parentOf(path: string | null): string {
    const n = path === null ? undefined : this.lib.tree().nodes.get(path);
    return !n ? this.cwd() : n.isFolder ? n.path : dirOf(n.path);
  }

  protected headerParent(): string {
    return this.parentOf(this.selected().size === 1 ? [...this.selected()][0] : null);
  }

  // ---- operations ----

  protected async newFolder(parent: string): Promise<void> {
    const name = await this.dialogs.prompt({
      title: 'New folder',
      label: parent ? `Inside ${parent}` : 'Inside the library folder',
      okText: 'Create',
    });
    if (!name) return;
    const path = parent ? `${parent}/${name}` : name;
    if (!(await this.lib.mkdir(path))) return;
    if (parent) this.lib.toggleExpanded(parent, true);
    this.selected.set(new Set([path]));
  }

  protected async rename(): Promise<void> {
    const path = this.selected().size === 1 ? [...this.selected()][0] : null;
    const n = path === null ? undefined : this.lib.tree().nodes.get(path);
    if (!path || !n) return;
    const name = await this.dialogs.prompt({
      title: n.isFolder ? 'Rename folder' : 'Rename track',
      label: n.isFolder ? 'Folder name' : 'Name (the extension stays)',
      value: n.name,
      okText: 'Rename',
    });
    if (!name || name === n.name) return;
    const to = await this.lib.rename(path, name);
    if (to) this.selected.set(new Set([to]));
  }

  protected reveal(): void {
    if (this.selected().size === 1) void this.lib.reveal([...this.selected()][0]);
    else void this.lib.open(this.cwd());
  }

  protected async trash(): Promise<void> {
    const paths = [...this.selected()];
    if (!paths.length) return;
    const files = this.lib.filesUnder(paths);
    const inUse = files.filter((f) => this.lib.membership().has(f)).length;
    const what = paths.length === 1 ? `"${this.lib.tree().nodes.get(paths[0])?.name ?? paths[0]}"` : `${paths.length} items`;
    const ok = await this.dialogs.confirm({
      title: 'Delete to Recycle Bin',
      message:
        `Move ${what} (${plural(files.length, 'audio file')}) to the Recycle Bin?` +
        (inUse
          ? ` ${inUse} selected ${inUse === 1 ? 'track is' : 'tracks are'} used in a playlist, soundboard or crate and will show as missing.`
          : ''),
      okText: 'Delete',
      danger: true,
    });
    if (ok && (await this.lib.trash(paths))) this.selected.set(new Set());
  }

  // ---- add to playlist / soundboard / crate ----

  protected async addDialog(kind: Kind): Promise<void> {
    const paths = this.lib.filesUnder(this.selected());
    if (!paths.length) return void this.notify.info('There are no audio files in the selection');
    const ref = this.dialog.open<string | undefined>(AddToDialog, { data: { kind, count: paths.length }, panelClass: 'ekho-dialog' });
    const id = await firstValueFrom(ref.closed, { defaultValue: undefined });
    const found = id ? ADD_KINDS[kind].list(this.data.data()).find((x) => x.id === id) : undefined;
    if (found) this.addPaths({ kind, id: found.id, name: found.name }, paths);
  }

  private addPaths(t: { kind: Kind; id: string; name: string }, paths: string[]): void {
    const added = ADD_KINDS[t.kind].add(this.data, t.id, paths);
    if (t.kind === 'playlist') return void this.notify.info(`Added ${plural(added, 'track')} to ${t.name}`);
    const board = t.kind === 'soundboard';
    const dup = paths.length - added;
    const noun = board ? 'sound' : 'track',
      where = board ? 'on the soundboard' : 'in the crate';
    this.notify.info(
      added
        ? `Added ${plural(added, noun)} to ${t.name}` + (dup ? ` (${dup} ${dup === 1 ? 'was' : 'were'} already ${where})` : '')
        : `Nothing added: ${dup === 1 ? `that ${noun} was` : `all ${dup} ${noun}s were`} already ${board ? 'on' : 'in'} ${t.name}`,
    );
  }

  // ---- add mode ----

  protected save(): void {
    const t = this.target();
    if (!t) return;
    const { add, remove } = this.diff();
    const k = ADD_KINDS[t.kind];
    if (remove.length) k.remove(this.data, t.id, new Set(remove));
    if (add.length) k.add(this.data, t.id, add);
    this.notify.info(pickSummary(add.length, remove.length));
    this.leave();
  }

  protected leave(): void {
    const t = this.target();
    void this.router.navigate(t ? [ADD_KINDS[t.kind].route, t.id] : ['/library']);
  }

  // ---- breadcrumbs as drop targets (dragging starts in the tree) ----

  protected crumbOver(e: DragEvent, dest: string): void {
    const ok = canMoveTo(this.lib.dragging, dest);
    this.crumbDrop.set(ok ? dest : null);
    if (!ok) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  }

  protected async crumbDropped(e: DragEvent, dest: string): Promise<void> {
    const paths = this.lib.dragging;
    this.crumbDrop.set(null);
    if (!canMoveTo(paths, dest)) return;
    e.preventDefault();
    await this.lib.move(paths, dest);
  }
}
