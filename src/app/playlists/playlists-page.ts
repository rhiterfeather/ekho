import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { CollectionTile } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { tileColors } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { EqBars } from '../player/eq-bars';
import { PlaylistPlayer } from '../player/playlist-player';

@Component({
  selector: 'ekho-playlists-page',
  imports: [CollectionTile, EqBars, PluralPipe, Reorder],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Playlists</h1>
        <div class="actions">
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New playlist</button>
        </div>
      </div>

      @if (store.data().playlists.length) {
        <div class="tile-grid">
          @for (p of store.data().playlists; track p.id; let i = $index) {
            @let here = player.playlistId() === p.id;
            @let live = here && player.playing();
            <ekho-collection-tile
              list="playlists"
              icon="queue_music"
              [item]="p"
              [color]="colors()[i]"
              [ekhoReorder]="p.id"
              (moved)="store.reorder('playlists', $event, p.id)"
              [class.current]="here"
              [class.live]="live"
            >
              <button
                tileArt
                class="icon-btn play accent"
                type="button"
                [disabled]="!p.entries.length"
                [title]="!p.entries.length ? 'Nothing to play yet' : !here ? 'Play from the start' : live ? 'Pause' : 'Resume'"
                (click)="$event.stopPropagation(); here ? player.toggle() : player.play(p.id)"
              >
                <span aria-hidden="true" class="icon filled">{{ live ? 'pause' : 'play_arrow' }}</span>
              </button>
              {{ p.entries.length | plural: 'track' }}
              @if (live) {
                <span class="now">· <ekho-eq-bars />Playing</span>
              }
            </ekho-collection-tile>
          }
        </div>
      } @else {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">queue_music</span>
          <p>No playlists yet. A playlist is an ordered list of tracks that play one at a time.</p>
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New playlist</button>
        </div>
      }
    </div>
  `,
  styles: `
    .play {
      position: absolute;
      right: 8px;
      bottom: 8px;
      opacity: 0;
      transition: opacity 0.12s;
      .icon {
        font-size: 22px;
      }
    }
    .tile:hover .play,
    .play:focus-visible {
      opacity: 1;
      /* An empty playlist's button shows dimmed, like any disabled button (styles.scss .icon-btn:disabled). */
      &:disabled {
        opacity: 0.4;
      }
    }
  `,
})
export class PlaylistsPage {
  protected readonly store = inject(DataStore);
  protected readonly player = inject(PlaylistPlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly colors = computed(() => tileColors(this.store.data().playlists));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew('playlist');
    if (name) void this.router.navigate(['/playlists', this.store.createPlaylist(name)]);
  }
}
