import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { CollectionTile } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { tileColors } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { SoundboardPlayer } from './soundboard-player';

@Component({
  selector: 'echo-soundboards-page',
  imports: [CollectionTile, PluralPipe, Reorder],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Soundboards</h1>
        <div class="actions">
          <button class="btn primary" type="button" (click)="create()">
            <span aria-hidden="true" class="icon">add</span>New soundboard
          </button>
        </div>
      </div>
      @if (boards().length === 0) {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">grid_view</span>
          <p>No soundboards yet. A soundboard is a grid of sounds you can fire off together.</p>
          <button class="btn primary" type="button" (click)="create()">
            <span aria-hidden="true" class="icon">add</span>Create a soundboard
          </button>
        </div>
      } @else {
        <div class="tile-grid">
          @for (b of boards(); track b.id; let i = $index) {
            @let n = player.playingOnBoard(b.id);
            <echo-collection-tile
              class="board"
              list="soundboards"
              icon="grid_view"
              [item]="b"
              [color]="colors()[i]"
              [echoReorder]="b.id"
              (moved)="store.reorder('soundboards', $event, b.id)"
              [class.live]="n > 0"
            >
              {{ b.sounds.length | plural: 'sound' }}
              @if (n) {
                <span class="now">· {{ n }} playing</span>
              }
            </echo-collection-tile>
          }
        </div>
      }
    </div>
  `,
  styles: `
    /* Sounds are green app-wide (pads, sound tray); several can play at once, so a live board glows green
       instead of taking the yellow "current" state crates and playlists use. */
    .board.live {
      border-color: var(--green);
      box-shadow: 0 0 10px color-mix(in srgb, var(--green) 45%, transparent);
    }
    .board .now {
      color: var(--green);
    }
  `,
})
export class SoundboardsPage {
  protected readonly store = inject(DataStore);
  protected readonly player = inject(SoundboardPlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly boards = computed(() => this.store.data().soundboards);
  protected readonly colors = computed(() => tileColors(this.boards()));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew('soundboard');
    if (name) void this.router.navigate(['/soundboards', this.store.createSoundboard(name)]);
  }
}
