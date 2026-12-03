import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Crate } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { KeyClick } from '../core/key-click';
import { CHIP_COLORS } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reorder } from '../core/reorder';
import { EqBars } from '../player/eq-bars';
import { CratePlayer } from './crate-player';

@Component({
  selector: 'echo-crates-page',
  imports: [RouterLink, CdkMenu, CdkMenuItem, CdkMenuTrigger, EqBars, PluralPipe, KeyClick, Reorder],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>Crates</h1>
        <div class="actions">
          <button class="btn" type="button" routerLink="/categories"><span class="icon">sell</span>Manage categories</button>
          <button class="btn primary" type="button" (click)="create()"><span class="icon">add</span>New crate</button>
        </div>
      </div>

      @if (store.data().crates.length) {
        <div class="grid">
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
              <div class="art" [style.--c]="color(i)">
                <span class="icon">inventory_2</span>
                @if (player.crateId() === c.id) {
                  <span class="now"><echo-eq-bars [playing]="player.playing()" /><span class="t">{{ player.title() }}</span></span>
                }
              </div>
              <div class="meta">
                <div class="text">
                  <div class="name" [title]="c.name">{{ c.name }}</div>
                  <div class="count">{{ c.tracks.length | plural: 'track' }}</div>
                </div>
                <button class="icon-btn" type="button" title="More" [cdkMenuTriggerFor]="menu" (click)="$event.stopPropagation()">
                  <span class="icon">more_vert</span>
                </button>
              </div>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="rename(c)"><span class="icon">edit</span>Rename</button>
                  <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="remove(c)"><span class="icon">delete</span>Delete</button>
                </div>
              </ng-template>
            </div>
          }
        </div>
      } @else {
        <div class="empty-state">
          <span class="icon">inventory_2</span>
          <p>No crates yet. A crate is a table of tracks you can search, sort, filter, pin and play one at a time.</p>
          <button class="btn primary" type="button" (click)="create()"><span class="icon">add</span>New crate</button>
        </div>
      }
    </div>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: 16px;
    }
    .tile {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px;
      cursor: pointer;
      transition: border-color 0.12s, box-shadow 0.12s;
      &:hover {
        border-color: var(--text-faint);
      }
      &.current {
        border-color: var(--yellow);
        &.live {
          box-shadow: var(--glow);
        }
      }
    }
    .art {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      aspect-ratio: 16 / 10;
      border-radius: 8px;
      background: linear-gradient(135deg, color-mix(in srgb, var(--c) 75%, var(--bg-1)), color-mix(in srgb, var(--c) 12%, var(--bg-1)));
      color: #fbf1c7;
      .icon {
        font-size: 44px;
        opacity: 0.8;
      }
    }
    .now {
      position: absolute;
      top: 8px;
      left: 8px;
      display: flex;
      align-items: center;
      gap: 4px;
      max-width: calc(100% - 16px);
      padding: 2px 8px 2px 6px;
      border-radius: 11px;
      background: rgba(29, 32, 33, 0.75);
      color: var(--green);
      font-size: 11.5px;
      font-weight: 600;
      echo-eq-bars {
        flex: none;
        font-size: 13px; /* whole 3px bars: (13px - 2 gaps of 2px) / 3 */
      }
      .t {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .text {
      flex: 1;
      min-width: 0;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
    }
    .count {
      color: var(--text-dim);
      font-size: 12px;
    }
  `,
})
export class CratesPage {
  protected readonly store = inject(DataStore);
  protected readonly player = inject(CratePlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected color(i: number): string {
    return CHIP_COLORS[i % CHIP_COLORS.length];
  }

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
