import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Crate } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { tileColors } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { TileArt, TileArtPicker } from '../core/tile-art';
import { EqBars } from '../player/eq-bars';
import { CratePlayer } from './crate-player';

@Component({
  selector: 'echo-crates-page',
  imports: [RouterLink, CdkMenu, CdkMenuItem, CdkMenuTrigger, EqBars, PluralPipe, KeyClick, Reorder, TileArt],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Crates</h1>
        <div class="actions">
          <button class="btn" type="button" routerLink="/categories"><span aria-hidden="true" class="icon">sell</span>Manage categories</button>
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New crate</button>
        </div>
      </div>

      @if (store.data().crates.length) {
        <div class="tile-grid">
          @for (c of store.data().crates; track c.id; let i = $index) {
            <div
              class="card tile"
              role="link"
              echoKeyClick
              [echoReorder]="c.id"
              (moved)="store.reorder('crates', $event, c.id)"
              [class.current]="player.crateId() === c.id"
              [class.live]="player.crateId() === c.id && player.playing()"
              [routerLink]="['/crates', c.id]"
            >
              <echo-tile-art icon="inventory_2" [art]="c.art" [color]="colors()[i]" />
              <div class="meta">
                <div class="text">
                  <div class="name" [title]="c.name">{{ c.name }}</div>
                  <div class="count">
                    {{ c.tracks.length | plural: 'track' }}
                    @if (player.crateId() === c.id) {
                      <span class="now" [title]="player.title()">· <echo-eq-bars [playing]="player.playing()" /><span class="t">{{ player.title() }}</span></span>
                    }
                  </div>
                </div>
                <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu" (click)="$event.stopPropagation()">
                  <span aria-hidden="true" class="icon">more_vert</span>
                </button>
              </div>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="rename(c)"><span aria-hidden="true" class="icon">edit</span>Rename</button>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="art.pick('crates', c.id)"><span aria-hidden="true" class="icon">image</span>{{ c.art ? 'Change image' : 'Set image' }}</button>
                  @if (c.art) {
                    <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="store.setArt('crates', c.id, undefined)"><span aria-hidden="true" class="icon">hide_image</span>Remove image</button>
                  }
                  <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="remove(c)"><span aria-hidden="true" class="icon">delete</span>Delete</button>
                </div>
              </ng-template>
            </div>
          }
        </div>
      } @else {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">inventory_2</span>
          <p>No crates yet. A crate is a table of tracks you can search, sort, filter, pin and play one at a time.</p>
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New crate</button>
        </div>
      }
    </div>
  `,
})
export class CratesPage {
  protected readonly store = inject(DataStore);
  protected readonly player = inject(CratePlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly art = inject(TileArtPicker);
  protected readonly colors = computed(() => tileColors(this.store.data().crates));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew('crate');
    if (name) void this.router.navigate(['/crates', this.store.createCrate(name)]);
  }

  protected async rename(c: Crate): Promise<void> {
    const name = await this.dialogs.promptRename('crate', c.name);
    if (name) this.store.updateCrate(c.id, (x) => ({ ...x, name }));
  }

  protected async remove(c: Crate): Promise<void> {
    if (await this.dialogs.confirmDelete('crate', c.name)) this.store.deleteCrate(c.id);
  }
}
