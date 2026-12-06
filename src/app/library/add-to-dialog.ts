import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import type { EkhoData } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { PluralPipe } from '../core/plural';

/** What library tracks can be added to. */
export type AddKind = 'playlist' | 'soundboard' | 'crate';

/** How library tracks reach one kind of container. */
interface KindSpec {
  /** Sidebar icon. */
  icon: string;
  /** List page route. */
  route: string;
  /** The containers of this kind, with the paths each holds. */
  list: (d: EkhoData) => { id: string; name: string; paths: string[] }[];
  /** A new empty container; returns its id. */
  create: (s: DataStore, name: string) => string;
  /** Returns how many were added: soundboards and crates skip paths they already hold. */
  add: (s: DataStore, id: string, paths: string[]) => number;
  remove: (s: DataStore, id: string, paths: ReadonlySet<string>) => void;
}

export const ADD_KINDS: Record<AddKind, KindSpec> = {
  playlist: {
    icon: 'queue_music',
    route: '/playlists',
    list: (d) => d.playlists.map((p) => ({ id: p.id, name: p.name, paths: p.entries.map((e) => e.path) })),
    create: (s, name) => s.createPlaylist(name),
    add: (s, id, paths) => s.addToPlaylist(id, paths),
    remove: (s, id, paths) => s.removeFromPlaylist(id, paths),
  },
  soundboard: {
    icon: 'grid_view',
    route: '/soundboards',
    list: (d) => d.soundboards.map((b) => ({ id: b.id, name: b.name, paths: b.sounds.map((s) => s.path) })),
    create: (s, name) => s.createSoundboard(name),
    add: (s, id, paths) => s.addToSoundboard(id, paths),
    remove: (s, id, paths) => s.removeFromSoundboard(id, paths),
  },
  crate: {
    icon: 'inventory_2',
    route: '/crates',
    list: (d) => d.crates.map((c) => ({ id: c.id, name: c.name, paths: c.tracks.map((t) => t.path) })),
    create: (s, name) => s.createCrate(name),
    add: (s, id, paths) => s.addToCrate(id, paths),
    remove: (s, id, paths) => s.removeFromCrate(id, paths),
  },
};

export interface AddToDialogData {
  kind: AddKind;
  count: number;
}

/** Pick an existing playlist/soundboard/crate or create one. Closes with its id (undefined when cancelled). */
@Component({
  selector: 'ekho-add-to-dialog',
  imports: [PluralPipe],
  host: { class: 'ekho-dialog-body' },
  template: `
    <h2>Add {{ opts.count | plural: 'track' }} to a {{ opts.kind }}</h2>
    <div class="list">
      @for (t of targets(); track t.id) {
        <button class="item" type="button" (click)="ref.close(t.id)">
          <span aria-hidden="true" class="icon">{{ icon }}</span>
          <span class="name">{{ t.name }}</span>
          <span class="badge">{{ t.paths.length }}</span>
        </button>
      } @empty {
        <p class="message">No {{ opts.kind }}s yet.</p>
      }
    </div>
    <div class="buttons">
      <button class="btn" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New {{ opts.kind }}…</button>
      <span class="grow"></span>
      <button class="btn" type="button" (click)="ref.close()">Cancel</button>
    </div>
  `,
  styles: `
    .list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 280px;
      overflow: auto;
      padding: 4px;
      background: var(--bg-1); // darker than the dialog: no outline needed
      border-radius: 8px;
    }
    .item {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 34px;
      padding: 0 10px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
      }
      .icon {
        color: var(--yellow);
      }
      .name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .list .message {
      padding: 12px;
      text-align: center;
    }
    .grow {
      flex: 1;
    }
  `,
})
export class AddToDialog {
  protected readonly opts = inject<AddToDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<string | undefined>>(DialogRef);
  private readonly data = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  protected readonly icon = ADD_KINDS[this.opts.kind].icon;

  protected readonly targets = computed(() => ADD_KINDS[this.opts.kind].list(this.data.data()));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew(this.opts.kind);
    if (name) this.ref.close(ADD_KINDS[this.opts.kind].create(this.data, name));
  }
}
