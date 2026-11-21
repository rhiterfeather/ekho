import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { SoundboardPlayer } from './soundboard-player';

@Component({
  selector: 'echo-soundboards-page',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Soundboards</h1>
        <div class="actions">
          <button class="btn" type="button" (click)="manageCategories()"><span class="icon">sell</span>Manage categories</button>
          <button class="btn primary" type="button" (click)="create()"><span class="icon">add</span>New soundboard</button>
        </div>
      </div>
      @if (boards().length === 0) {
        <div class="empty-state">
          <span class="icon">grid_view</span>
          <p>No soundboards yet. A soundboard is a grid of sounds you can fire off together.</p>
          <button class="btn primary" type="button" (click)="create()"><span class="icon">add</span>Create a soundboard</button>
        </div>
      } @else {
        <div class="grid">
          @for (b of boards(); track b.id) {
            <div class="card board" [class.live]="player.playingOnBoard(b.id) > 0" role="link" tabindex="0" (click)="open(b.id)" (keydown.enter)="open(b.id)">
              <span class="icon big">grid_view</span>
              <div class="info">
                <div class="name">{{ b.name }}</div>
                <div class="meta">
                  {{ b.sounds.length }} {{ b.sounds.length === 1 ? 'sound' : 'sounds' }}
                  @if (player.playingOnBoard(b.id); as n) {
                    <span class="now"><span class="led on"></span>{{ n }} playing</span>
                  }
                </div>
              </div>
              <button class="icon-btn menu-btn" type="button" title="More" [cdkMenuTriggerFor]="menu" (click)="$event.stopPropagation()">
                <span class="icon">more_vert</span>
              </button>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="rename(b.id, b.name)"><span class="icon">edit</span>Rename</button>
                  <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="remove(b.id, b.name)"><span class="icon">delete</span>Delete</button>
                </div>
              </ng-template>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 14px;
    }
    .board {
      position: relative;
      display: flex;
      align-items: center;
      gap: 14px;
      cursor: pointer;
      transition: border-color 0.12s, box-shadow 0.12s;
      &:hover {
        border-color: var(--neon-cyan);
        box-shadow: var(--glow);
      }
      &.live {
        border-color: color-mix(in srgb, var(--neon-lime) 60%, var(--border));
      }
    }
    .big {
      font-size: 32px;
      color: var(--neon-cyan);
    }
    .info {
      flex: 1;
      min-width: 0;
    }
    .name {
      overflow: hidden;
      font-size: 16px;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--text-dim);
      font-size: 12px;
    }
    .now {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--neon-lime);
    }
  `,
})
export class SoundboardsPage {
  protected readonly store = inject(DataStore);
  protected readonly player = inject(SoundboardPlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly boards = computed(() => this.store.data().soundboards);

  protected open(id: string): void {
    void this.router.navigate(['/soundboards', id]);
  }

  protected manageCategories(): void {
    void this.router.navigate(['/categories']);
  }

  protected async create(): Promise<void> {
    const name = await this.dialogs.prompt({ title: 'New soundboard', label: 'Name', okText: 'Create' });
    if (name) this.open(this.store.createSoundboard(name));
  }

  protected async rename(id: string, current: string): Promise<void> {
    const name = await this.dialogs.prompt({ title: 'Rename soundboard', label: 'Name', value: current, okText: 'Rename' });
    if (name) this.store.update((d) => ({ ...d, soundboards: d.soundboards.map((b) => (b.id === id ? { ...b, name } : b)) }));
  }

  protected async remove(id: string, name: string): Promise<void> {
    if (!(await this.dialogs.confirm({ title: 'Delete soundboard', message: `Delete "${name}"? The audio files stay in your library.`, okText: 'Delete', danger: true }))) return;
    this.store.update((d) => ({ ...d, soundboards: d.soundboards.filter((b) => b.id !== id) }));
  }
}
