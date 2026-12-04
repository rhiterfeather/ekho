import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { tileColors } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { TileArt, TileArtPicker } from '../core/tile-art';
import { EqBars } from '../player/eq-bars';
import { PlaylistPlayer } from '../player/playlist-player';
import type { Playlist } from '../../../shared/data';

@Component({
  selector: 'echo-playlists-page',
  imports: [RouterLink, CdkMenu, CdkMenuItem, CdkMenuTrigger, EqBars, PluralPipe, KeyClick, Reorder, TileArt],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Playlists</h1>
        <div class="actions">
          <button class="btn primary" (click)="create()"><span aria-hidden="true" class="icon">add</span>New playlist</button>
        </div>
      </div>

      @if (store.data().playlists.length) {
        <div class="tile-grid">
          @for (p of store.data().playlists; track p.id; let i = $index) {
            @let here = player.playlistId() === p.id;
            @let live = here && player.playing();
            <div
              class="card tile"
              role="link"
              echoKeyClick
              [echoReorder]="p.id"
              (moved)="store.reorder('playlists', $event, p.id)"
              [class.current]="here"
              [class.live]="live"
              [routerLink]="['/playlists', p.id]"
            >
              <echo-tile-art icon="queue_music" [art]="p.art" [color]="colors()[i]">
                <button
                  class="icon-btn play accent"
                  [disabled]="!p.entries.length"
                  [title]="!here ? 'Play from the start' : live ? 'Pause' : 'Resume'"
                  (click)="$event.stopPropagation(); here ? player.toggle() : player.play(p.id)"
                >
                  <span aria-hidden="true" class="icon filled">{{ live ? 'pause' : 'play_arrow' }}</span>
                </button>
              </echo-tile-art>
              <div class="meta">
                <div class="text">
                  <div class="name" [title]="p.name">{{ p.name }}</div>
                  <div class="count">
                    {{ p.entries.length | plural: 'track' }}
                    @if (live) {
                      <span class="now">· <echo-eq-bars />Playing</span>
                    }
                  </div>
                </div>
                <button class="icon-btn" title="More" [cdkMenuTriggerFor]="menu" (click)="$event.stopPropagation()">
                  <span aria-hidden="true" class="icon">more_vert</span>
                </button>
              </div>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="rename(p)"><span aria-hidden="true" class="icon">edit</span>Rename</button>
                  <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="art.pick('playlists', p.id)"><span aria-hidden="true" class="icon">image</span>{{ p.art ? 'Change image' : 'Set image' }}</button>
                  @if (p.art) {
                    <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="store.setArt('playlists', p.id, undefined)"><span aria-hidden="true" class="icon">hide_image</span>Remove image</button>
                  }
                  <button class="menu-item danger" cdkMenuItem (cdkMenuItemTriggered)="remove(p)"><span aria-hidden="true" class="icon">delete</span>Delete</button>
                </div>
              </ng-template>
            </div>
          }
        </div>
      } @else {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">queue_music</span>
          No playlists yet
          <button class="btn primary" (click)="create()"><span aria-hidden="true" class="icon">add</span>New playlist</button>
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
    }
  `,
})
export class PlaylistsPage {
  protected readonly store = inject(DataStore);
  protected readonly player = inject(PlaylistPlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly art = inject(TileArtPicker);
  protected readonly colors = computed(() => tileColors(this.store.data().playlists));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew('playlist');
    if (name) void this.router.navigate(['/playlists', this.store.createPlaylist(name)]);
  }

  protected async rename(p: Playlist): Promise<void> {
    const name = await this.dialogs.promptRename('playlist', p.name);
    if (name) this.store.updatePlaylist(p.id, (x) => ({ ...x, name }));
  }

  protected async remove(p: Playlist): Promise<void> {
    if (await this.dialogs.confirmDelete('playlist', p.name)) this.store.deletePlaylist(p.id);
  }
}
