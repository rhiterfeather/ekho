import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CollectionTile } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { tileColors } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { EqBars } from '../player/eq-bars';
import { CratePlayer } from './crate-player';

@Component({
  selector: 'echo-crates-page',
  imports: [RouterLink, CollectionTile, EqBars, PluralPipe, Reorder],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Crates</h1>
        <div class="actions">
          <button class="btn" type="button" routerLink="/categories">
            <span aria-hidden="true" class="icon">sell</span>Manage categories
          </button>
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New crate</button>
        </div>
      </div>

      @if (store.data().crates.length) {
        <div class="tile-grid">
          @for (c of store.data().crates; track c.id; let i = $index) {
            @let here = player.crateId() === c.id;
            <echo-collection-tile
              list="crates"
              icon="inventory_2"
              [item]="c"
              [color]="colors()[i]"
              [echoReorder]="c.id"
              (moved)="store.reorder('crates', $event, c.id)"
              [class.current]="here"
              [class.live]="here && player.playing()"
            >
              {{ c.tracks.length | plural: 'track' }}
              @if (here) {
                <span class="now" [title]="player.title()"
                  >· <echo-eq-bars [playing]="player.playing()" /><span class="t">{{ player.title() }}</span></span
                >
              }
            </echo-collection-tile>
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

  protected readonly colors = computed(() => tileColors(this.store.data().crates));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew('crate');
    if (name) void this.router.navigate(['/crates', this.store.createCrate(name)]);
  }
}
