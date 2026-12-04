import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { chipColor } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { EqBars } from '../player/eq-bars';
import { PlaylistPlayer } from '../player/playlist-player';
import type { Playlist } from '../../../shared/data';

@Component({
  selector: 'echo-playlists-page',
  imports: [RouterLink, CdkMenu, CdkMenuItem, CdkMenuTrigger, EqBars, PluralPipe, KeyClick, Reorder],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Playlists</h1>
        <div class="actions">
          <button class="btn primary" (click)="create()"><span class="icon">add</span>New playlist</button>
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
              <div class="art" [style.--c]="color(i)">
                <span class="icon">queue_music</span>
                <button
                  class="icon-btn play accent"
                  [disabled]="!p.entries.length"
                  [title]="!here ? 'Play from the start' : live ? 'Pause' : 'Resume'"
                  (click)="$event.stopPropagation(); here ? player.toggle() : player.play(p.id)"
                >
                  <span class="icon filled">{{ live ? 'pause' : 'play_arrow' }}</span>
                </button>
              </div>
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
                  <span class="icon">more_vert</span>
                </button>
              </div>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="rename(p)"><span class="icon">edit</span>Rename</button>
                  <button class="menu-item danger" cdkMenuItem (cdkMenuItemTriggered)="remove(p)"><span class="icon">delete</span>Delete</button>
                </div>
              </ng-template>
            </div>
          }
        </div>
      } @else {
        <div class="empty-state">
          <span class="icon">queue_music</span>
          No playlists yet
          <button class="btn primary" (click)="create()"><span class="icon">add</span>New playlist</button>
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

  protected readonly color = chipColor;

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
