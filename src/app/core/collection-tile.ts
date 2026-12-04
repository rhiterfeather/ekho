import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, Injectable, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import type { Collection } from '../../../shared/data';
import { DataStore, type CollectionList } from './data-store';
import { DialogService } from './dialogs';
import { KeyClick } from './key-click';
import { TileArt, TileArtPicker } from './tile-art';

/** 'playlists' -> 'playlist': the word the dialogs use. */
const noun = (list: CollectionList) => list.slice(0, -1);

/** Rename and delete for playlists, soundboards and crates, worded the same everywhere. */
@Injectable({ providedIn: 'root' })
export class CollectionActions {
  private readonly store = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  async rename(list: CollectionList, c: Collection): Promise<void> {
    const name = await this.dialogs.promptRename(noun(list), c.name);
    if (name) this.store.rename(list, c.id, name);
  }

  /** Asks first; the audio files stay. From the collection's own page, `leave` goes back to the list before it is gone. */
  async remove(list: CollectionList, c: Collection, leave = false): Promise<void> {
    if (!(await this.dialogs.confirmDelete(noun(list), c.name))) return;
    if (leave) void this.router.navigate(['/', list]);
    this.store.deleteCollection(list, c.id);
  }
}

/**
 * A playlist, soundboard or crate on its list page: art, name, the "More" menu (rename, image, delete); a click
 * opens it. The page projects the status line under the name, and an element marked `tileArt` onto the art (a play
 * button). The page also sets `current`/`live` and drag-to-reorder on the host.
 */
@Component({
  selector: 'ekho-collection-tile',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, TileArt],
  hostDirectives: [KeyClick],
  host: { class: 'card tile', role: 'link', '(click)': 'open()' },
  template: `
    <ekho-tile-art [icon]="icon()" [art]="item().art" [color]="color()"><ng-content select="[tileArt]" /></ekho-tile-art>
    <div class="meta">
      <div class="text">
        <div class="name" [title]="item().name">{{ item().name }}</div>
        <div class="count"><ng-content /></div>
      </div>
      <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu" (click)="$event.stopPropagation()">
        <span aria-hidden="true" class="icon">more_vert</span>
      </button>
    </div>
    <ng-template #menu>
      <div class="menu" cdkMenu>
        <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="actions.rename(list(), item())">
          <span aria-hidden="true" class="icon">edit</span>Rename
        </button>
        <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="art.pick(list(), item().id)">
          <span aria-hidden="true" class="icon">image</span>{{ item().art ? 'Change image' : 'Set image' }}
        </button>
        @if (item().art) {
          <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="store.setArt(list(), item().id, undefined)">
            <span aria-hidden="true" class="icon">hide_image</span>Remove image
          </button>
        }
        <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="actions.remove(list(), item())">
          <span aria-hidden="true" class="icon">delete</span>Delete
        </button>
      </div>
    </ng-template>
  `,
})
export class CollectionTile {
  readonly list = input.required<CollectionList>();
  readonly item = input.required<Collection>();
  readonly icon = input.required<string>();
  /** Gradient color (from tileColors), unused while there's art. */
  readonly color = input<string | null>(null);

  protected readonly store = inject(DataStore);
  protected readonly actions = inject(CollectionActions);
  protected readonly art = inject(TileArtPicker);
  private readonly router = inject(Router);

  protected open(): void {
    void this.router.navigate(['/', this.list(), this.item().id]);
  }
}
