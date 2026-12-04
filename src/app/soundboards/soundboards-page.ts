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
import { SoundboardPlayer } from './soundboard-player';

@Component({
  selector: 'echo-soundboards-page',
  imports: [RouterLink, CdkMenu, CdkMenuItem, CdkMenuTrigger, PluralPipe, KeyClick, Reorder, TileArt],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Soundboards</h1>
        <div class="actions">
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>New soundboard</button>
        </div>
      </div>
      @if (boards().length === 0) {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">grid_view</span>
          <p>No soundboards yet. A soundboard is a grid of sounds you can fire off together.</p>
          <button class="btn primary" type="button" (click)="create()"><span aria-hidden="true" class="icon">add</span>Create a soundboard</button>
        </div>
      } @else {
        <div class="tile-grid">
          @for (b of boards(); track b.id; let i = $index) {
            @let n = player.playingOnBoard(b.id);
            <div
              class="card tile board"
              [class.live]="n > 0"
              role="link"
              echoKeyClick
              [echoReorder]="b.id"
              (moved)="store.reorder('soundboards', $event, b.id)"
              [routerLink]="['/soundboards', b.id]"
            >
              <echo-tile-art icon="grid_view" [art]="b.art" [color]="colors()[i]" />
              <div class="meta">
                <div class="text">
                  <div class="name" [title]="b.name">{{ b.name }}</div>
                  <div class="count">
                    {{ b.sounds.length | plural: 'sound' }}
                    @if (n) {
                      <span class="now">· {{ n }} playing</span>
                    }
                  </div>
                </div>
                <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu" (click)="$event.stopPropagation()">
                  <span aria-hidden="true" class="icon">more_vert</span>
                </button>
              </div>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="rename(b.id, b.name)"><span aria-hidden="true" class="icon">edit</span>Rename</button>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="art.pick('soundboards', b.id)"><span aria-hidden="true" class="icon">image</span>{{ b.art ? 'Change image' : 'Set image' }}</button>
                  @if (b.art) {
                    <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="store.setArt('soundboards', b.id, undefined)"><span aria-hidden="true" class="icon">hide_image</span>Remove image</button>
                  }
                  <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="remove(b.id, b.name)"><span aria-hidden="true" class="icon">delete</span>Delete</button>
                </div>
              </ng-template>
            </div>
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

  protected readonly art = inject(TileArtPicker);
  protected readonly colors = computed(() => tileColors(this.boards()));

  protected async create(): Promise<void> {
    const name = await this.dialogs.promptNew('soundboard');
    if (name) void this.router.navigate(['/soundboards', this.store.createSoundboard(name)]);
  }

  protected async rename(id: string, current: string): Promise<void> {
    const name = await this.dialogs.promptRename('soundboard', current);
    if (name) this.store.updateSoundboard(id, (b) => ({ ...b, name }));
  }

  protected async remove(id: string, name: string): Promise<void> {
    if (await this.dialogs.confirmDelete('soundboard', name)) this.store.deleteSoundboard(id);
  }
}
