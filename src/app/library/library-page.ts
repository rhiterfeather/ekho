import { Dialog } from '@angular/cdk/dialog';
import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { NotifyService } from '../core/notify';
import { plural } from '../core/plural';
import { ADD_KINDS, AddToDialog, type AddKind as Kind } from './add-to-dialog';
import { LibraryStore } from './library-store';
import { pickDiff, pickSummary } from './library-pick';
import { dirOf, visibleRows, type TreeNode } from './library-tree';

@Component({
  selector: 'echo-library-page',
  imports: [RouterLink, CdkContextMenuTrigger, CdkMenu, CdkMenuItem],
  template: `
    <div class="page">
      @if (target(); as t) {
        <div class="banner">
          <span aria-hidden="true" class="icon">{{ t.icon }}</span>
          <span class="what">Adding to {{ t.kind }} <b>{{ t.name }}</b></span>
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
          <button class="icon-btn" type="button" title="Back" (click)="go(dirOf(cwd()))"><span aria-hidden="true" class="icon">arrow_back</span></button>
        }
        <h1>{{ cwd() ? lib.tree().nodes.get(cwd())?.name : 'Library' }}</h1>
        @if (!cwd() && lib.scan(); as scan) {
          <span class="root mono" [title]="scan.root">{{ scan.root }}</span>
        }
        @if (!addTo()) {
          <div class="actions">
            <button class="btn" type="button" (click)="newFolder(headerParent())"><span aria-hidden="true" class="icon">create_new_folder</span>New folder</button>
            <button class="btn" type="button" (click)="lib.open(cwd())"><span aria-hidden="true" class="icon">folder_open</span>Open in Explorer</button>
          </div>
        }
      </div>
      @if (cwd()) {
        <nav class="crumbs">
          @for (c of crumbs(); track c.path; let last = $last) {
            @if (last) {
              <span class="here">{{ c.name }}</span>
            } @else {
              <button
                type="button"
                class="crumb"
                [class.drop]="crumbDrop() === c.path"
                (click)="go(c.path)"
                (dragover)="onCrumbOver($event, c.path)"
                (dragleave)="crumbDrop.set(null)"
                (drop)="onCrumbDrop($event, c.path)"
              >{{ c.name }}</button>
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
            <p>Echo lists the audio files in your library folder.</p>
            <p>Put some mp3, wav, ogg, flac or m4a files in it (folders are fine), and they show up here.</p>
            <button class="btn" type="button" (click)="lib.open('')"><span aria-hidden="true" class="icon">folder_open</span>Open in Explorer</button>
          </div>
        }
        <div
          class="tree"
          tabindex="0"
          [class.drop-root]="dropTarget() === cwd()"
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
          @for (n of rows(); track n.path) {
            <div
              class="row"
              [attr.data-path]="n.path"
              [style.padding-left.px]="8 + (n.depth - base()) * 20"
              [class.sel]="selected().has(n.path)"
              [class.drop]="dropTarget() === n.path"
              [attr.draggable]="addTo() ? null : 'true'"
            >
              @if (n.isFolder) {
                <span aria-hidden="true" class="icon chev">{{ lib.expanded().has(n.path) ? 'expand_more' : 'chevron_right' }}</span>
              } @else {
                <span class="chev-gap"></span>
              }
              @if (target()) {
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
                    <span role="img" [attr.aria-label]="inList(m.playlists, 'playlist')" [title]="m.playlists.join('\n')"><span aria-hidden="true" class="icon">queue_music</span>{{ m.playlists.length }}</span>
                  }
                  @if (m.boards.length) {
                    <span role="img" [attr.aria-label]="inList(m.boards, 'soundboard')" [title]="m.boards.join('\n')"><span aria-hidden="true" class="icon">grid_view</span>{{ m.boards.length }}</span>
                  }
                  @if (m.crates.length) {
                    <span role="img" [attr.aria-label]="inList(m.crates, 'crate')" [title]="m.crates.join('\n')"><span aria-hidden="true" class="icon">inventory_2</span>{{ m.crates.length }}</span>
                  }
                </span>
              }
            </div>
          }
          @if (cwd() && !rows().length) {
            <div class="hint">This folder has no audio files.</div>
          }
        </div>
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
        <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="newFolder(contextParent())">
          <span aria-hidden="true" class="icon">create_new_folder</span>New folder
        </button>
        @if (selected().size === 1) {
          <button class="menu-item" cdkMenuItem type="button" (cdkMenuItemTriggered)="rename()"><span aria-hidden="true" class="icon">edit</span>Rename</button>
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
    .hint {
      padding: 14px;
      color: var(--text-faint);
    }
    .tree {
      padding: 6px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      // Thin muted separators: a 1px line after every 32px row. Relies on rows being exactly 32px high.
      background-color: var(--bg-1);
      background-image: repeating-linear-gradient(to bottom, transparent 0 32px, color-mix(in srgb, var(--border) 80%, transparent) 32px 33px);
      background-origin: content-box;
      background-repeat: no-repeat; // the gradient already fills the content box; no stray lines in the padding
      outline: none;
      &.drop-root {
        border-color: var(--yellow);
      }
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
      margin-bottom: 1px; // the gap holds the separator line drawn by .tree, so highlights never include it
      &:last-child {
        margin-bottom: 0;
      }
      &:hover {
        background: var(--bg-2);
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

  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly checked = signal<ReadonlySet<string>>(new Set());
  protected readonly dropTarget = signal<string | null>(null);
  protected readonly crumbDrop = signal<string | null>(null);

  /** The folder shown: `dir`, or its nearest existing ancestor ('' = root). */
  protected readonly cwd = computed(() => {
    const nodes = this.lib.tree().nodes;
    let d = this.lib.scan() ? this.dir() ?? '' : '';
    while (d && !nodes.get(d)?.isFolder) d = dirOf(d);
    return d;
  });
  protected readonly base = computed(() => this.lib.tree().nodes.get(this.cwd())?.depth ?? -1);
  protected readonly rows = computed(() => {
    const n = this.lib.tree().nodes.get(this.cwd());
    return n ? visibleRows(n, this.lib.expanded()) : [];
  });
  protected readonly crumbs = computed(() => {
    const out = [{ path: '', name: 'Library' }];
    let p = '';
    for (const part of this.cwd().split('/').filter(Boolean)) out.push({ path: (p = p ? `${p}/${part}` : part), name: part });
    return out;
  });
  /** Row that was right-clicked (null = empty area). */
  private readonly ctx = signal<string | null>(null);
  private anchor: string | null = null;
  private dragging: string[] = [];

  /** The playlist/soundboard/crate being added to, with the paths it already holds. */
  protected readonly target = computed(() => {
    const v = this.addTo();
    const i = v?.indexOf(':') ?? -1;
    if (!v || i < 0) return null;
    const kind = v.slice(0, i) as Kind, id = v.slice(i + 1);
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

  /** Folder check state in add mode: 0 none, 1 some, 2 all. */
  private readonly folderState = computed(() => {
    const out = new Map<string, number>();
    if (!this.target()) return out;
    const checked = this.checked();
    for (const [path, n] of this.lib.tree().nodes) {
      if (!n.isFolder || !path) continue;
      const on = n.leaves.filter((l) => checked.has(l)).length;
      out.set(path, !on ? 0 : on === n.leaves.length ? 2 : 1);
    }
    return out;
  });

  protected readonly singleFile = computed(() => {
    const [only] = this.selected().size === 1 ? this.selected() : [];
    const n = only === undefined ? undefined : this.lib.tree().nodes.get(only);
    return n && !n.isFolder ? n : null;
  });

  constructor() {
    // Another target (or none): start from a clean selection; add mode starts with what the target holds checked.
    effect(() => {
      this.addTo();
      untracked(() => {
        this.checked.set(new Set(this.target()?.has));
        this.selected.set(new Set());
      });
    });
    // Entering another folder clears the selection (add-mode checks stay).
    effect(() => {
      this.cwd();
      untracked(() => this.selected.set(new Set()));
    });
    // The folder in the URL is gone: show (and link to) its nearest existing ancestor.
    effect(() => {
      const cwd = this.cwd(), dir = this.dir() ?? '';
      if (this.lib.scan() && cwd !== dir) untracked(() => this.go(cwd, true));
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

  /** Shows a folder ('' = library root), keeping the add-mode target in the URL. */
  protected go(dir: string, replace = false): void {
    void this.router.navigate(['/library'], { queryParams: { dir: dir || null }, queryParamsHandling: 'merge', replaceUrl: replace });
  }

  protected boxIcon(n: TreeNode): string {
    const s = n.isFolder ? this.folderState().get(n.path) : this.checked().has(n.path) ? 2 : 0;
    return s === 2 ? 'check_box' : s === 1 ? 'indeterminate_check_box' : 'check_box_outline_blank';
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
      const rows = this.rows();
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
    if (!n || (e.target as HTMLElement).closest('.chev')) return;
    if (n.isFolder) this.go(n.path);
    else if (!this.addTo()) void this.lib.open(n.path);
  }

  /** Add mode: toggle a track, or check/uncheck everything in a folder. */
  private pick(n: TreeNode): void {
    const paths = n.isFolder ? n.leaves : [n.path];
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
      this.selected.set(new Set(this.rows().map((r) => r.path)));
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
    return !n ? this.cwd() : n.isFolder ? n.path : dirOf(n.path);
  }

  protected contextParent(): string {
    return this.parentOf(this.ctx());
  }

  protected headerParent(): string {
    return this.parentOf(this.selected().size === 1 ? [...this.selected()][0] : null);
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

  /** Spoken name of a usage badge ("In 2 playlists"); its tooltip, read as the description, lists them. */
  protected inList(names: string[], noun: string): string {
    return `In ${plural(names.length, noun)}`;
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
        (inUse ? ` ${inUse} of the selected ${inUse === 1 ? 'track is' : 'tracks are'} used in playlists, soundboards or crates and will show as missing.` : ''),
      okText: 'Delete',
      danger: true,
    });
    if (ok && (await this.lib.trash(paths))) this.selected.set(new Set());
  }

  // ---- add to playlist / soundboard / crate ----

  protected async addDialog(kind: Kind): Promise<void> {
    const paths = this.lib.filesUnder(this.selected());
    if (!paths.length) return void this.notify.info('There are no audio files in the selection');
    const ref = this.dialog.open<string | undefined>(AddToDialog, { data: { kind, count: paths.length }, panelClass: 'echo-dialog' });
    const id = await firstValueFrom(ref.closed, { defaultValue: undefined });
    const found = id ? ADD_KINDS[kind].list(this.data.data()).find((x) => x.id === id) : undefined;
    if (found) this.addPaths({ kind, id: found.id, name: found.name }, paths);
  }

  private addPaths(t: { kind: Kind; id: string; name: string }, paths: string[]): void {
    if (t.kind === 'playlist') {
      this.data.addToPlaylist(t.id, paths);
      this.notify.info(`Added ${plural(paths.length, 'track')} to ${t.name}`);
      return;
    }
    const board = t.kind === 'soundboard';
    const added = board ? this.data.addToSoundboard(t.id, paths) : this.data.addToCrate(t.id, paths);
    const dup = paths.length - added;
    const noun = board ? 'sound' : 'track', where = board ? 'on the board' : 'in the crate';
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
    if (remove.length) {
      const gone = new Set(remove);
      if (t.kind === 'playlist') this.data.updatePlaylist(t.id, (p) => ({ ...p, entries: p.entries.filter((e) => !gone.has(e.path)) }));
      else if (t.kind === 'soundboard') this.data.updateSoundboard(t.id, (b) => ({ ...b, sounds: b.sounds.filter((s) => !gone.has(s.path)) }));
      else this.data.removeFromCrate(t.id, gone);
    }
    if (add.length) {
      if (t.kind === 'playlist') this.data.addToPlaylist(t.id, add);
      else if (t.kind === 'soundboard') this.data.addToSoundboard(t.id, add);
      else this.data.addToCrate(t.id, add);
    }
    this.notify.info(pickSummary(add.length, remove.length));
    this.leave();
  }

  protected leave(): void {
    const t = this.target();
    void this.router.navigate(t ? [ADD_KINDS[t.kind].route, t.id] : ['/library']);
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
    return this.okDest(n ? this.parentOf(n.path) : this.cwd());
  }

  private okDest(dest: string): string | null {
    const bad = this.dragging.some((p) => dest === p || dest.startsWith(p + '/'));
    return bad || this.dragging.every((p) => dirOf(p) === dest) ? null : dest;
  }

  protected onCrumbOver(e: DragEvent, dest: string): void {
    const ok = this.okDest(dest) !== null;
    this.crumbDrop.set(ok ? dest : null);
    if (!ok) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  }

  protected async onCrumbDrop(e: DragEvent, dest: string): Promise<void> {
    const paths = this.dragging, ok = this.okDest(dest) !== null;
    this.endDrag();
    if (!ok) return;
    e.preventDefault();
    await this.lib.move(paths, dest);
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
    this.crumbDrop.set(null);
  }
}
