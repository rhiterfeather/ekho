import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';
import { trackName } from '../core/media';
import { EqBars } from '../player/eq-bars';
import { PlaylistPlayer } from '../player/playlist-player';

@Component({
  selector: 'echo-playlist-page',
  imports: [RouterLink, CdkDropList, CdkDrag, CdkDragHandle, EqBars],
  template: `
    <div class="page">
      @if (playlist(); as p) {
        <div class="head">
          <button class="icon-btn" type="button" title="All playlists" routerLink="/playlists"><span class="icon">arrow_back</span></button>
          <h1>
            {{ p.name }}
            <button class="icon-btn" title="Rename" (click)="rename()"><span class="icon">edit</span></button>
          </h1>
          <span class="sub">{{ p.entries.length }} {{ p.entries.length === 1 ? 'track' : 'tracks' }}</span>
        </div>
        <div class="toolbar">
          <button class="btn primary" [disabled]="!p.entries.length" (click)="playPause()">
            <span class="icon filled">{{ current() && player.playing() ? 'pause' : 'play_arrow' }}</span>
            {{ current() && player.playing() ? 'Pause' : 'Play' }}
          </button>
          <button class="icon-btn" [class.active]="p.shuffle" title="Shuffle" (click)="player.toggleShuffle(p.id)">
            <span class="icon">shuffle</span>
          </button>
          <button class="icon-btn" [class.active]="p.loop" title="Loop" (click)="player.toggleLoop(p.id)">
            <span class="icon">repeat</span>
          </button>
          <span class="icon vol-icon">{{ p.volume === 0 ? 'volume_off' : 'volume_up' }}</span>
          <input
            class="slider"
            type="range"
            min="0"
            max="1"
            step="0.01"
            aria-label="Playlist volume"
            [value]="p.volume"
            [style.--p]="p.volume * 100 + '%'"
            (input)="player.setVolume(+$any($event.target).value, p.id)"
          />
          <span class="spacer"></span>
          <a class="btn" [routerLink]="['/library']" [queryParams]="{ addTo: 'playlist:' + p.id }"><span class="icon">add</span>Add tracks</a>
          <button class="btn danger" (click)="remove()"><span class="icon">delete</span>Delete</button>
        </div>

        @if (p.entries.length) {
          <div class="list" cdkDropList (cdkDropListDropped)="drop($event)">
            @for (e of p.entries; track e.id; let i = $index) {
              <div
                class="row"
                cdkDrag
                [class.playing]="current() && player.entryId() === e.id"
                [class.missing]="player.isMissing(e.path)"
                (dblclick)="player.play(p.id, e.id)"
              >
                <span class="grip" cdkDragHandle><span class="icon">drag_indicator</span></span>
                <span class="pos mono">
                  @if (current() && player.entryId() === e.id) {
                    <echo-eq-bars class="eq" [playing]="player.playing()" />
                  } @else {
                    {{ i + 1 }}
                  }
                </span>
                <span class="title">{{ name(e.path) }}</span>
                <span class="folder">{{ folder(e.path) }}</span>
                @if (player.isMissing(e.path)) {
                  <span class="chip miss" style="--c: var(--neon-red)">missing</span>
                }
                <button class="icon-btn" title="Remove from playlist" (click)="removeEntry(e.id)"><span class="icon">close</span></button>
              </div>
            }
          </div>
        } @else {
          <div class="empty-state">
            <span class="icon">library_music</span>
            This playlist is empty
            <a class="btn primary" [routerLink]="['/library']" [queryParams]="{ addTo: 'playlist:' + p.id }"><span class="icon">add</span>Add tracks</a>
          </div>
        }
      } @else {
        <div class="empty-state">
          <span class="icon">search_off</span>
          Playlist not found
          <a class="btn" routerLink="/playlists">Back to playlists</a>
        </div>
      }
    </div>
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
      h1 {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 22px;
        font-weight: 600;
      }
    }
    .sub {
      color: var(--text-dim);
    }
    .toolbar {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 16px;
      .slider {
        width: 120px;
      }
    }
    .vol-icon {
      margin-left: 8px;
      color: var(--text-dim);
    }
    .spacer {
      flex: 1;
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      height: 42px;
      padding: 0 8px 0 4px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: var(--bg-1);
      &:hover {
        background: var(--bg-2);
      }
      &.playing {
        border-color: color-mix(in srgb, var(--neon-cyan) 55%, transparent);
        background: color-mix(in srgb, var(--neon-cyan) 10%, var(--bg-1));
        .title {
          color: var(--neon-cyan);
        }
      }
      &.missing .title {
        color: var(--text-faint);
        text-decoration: line-through;
      }
    }
    .grip {
      display: flex;
      color: var(--text-faint);
      cursor: grab;
    }
    .pos {
      width: 28px;
      text-align: center;
      color: var(--text-dim);
      font-size: 12.5px;
    }
    .eq {
      color: var(--neon-cyan);
      font-size: 16px;
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }
    .folder {
      max-width: 35%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-faint);
      font-size: 12px;
    }
    .cdk-drag-preview {
      display: flex;
      align-items: center;
      gap: 12px;
      height: 42px;
      padding: 0 8px 0 4px;
      border-radius: 8px;
      background: var(--bg-3);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    }
    .cdk-drag-placeholder {
      opacity: 0.3;
    }
    .cdk-drag-animating,
    .list.cdk-drop-list-dragging .row:not(.cdk-drag-placeholder) {
      transition: transform 0.2s;
    }
  `,
})
export class PlaylistPage {
  /** Route param. */
  readonly id = input.required<string>();

  protected readonly store = inject(DataStore);
  protected readonly player = inject(PlaylistPlayer);
  private readonly dialogs = inject(DialogService);
  private readonly router = inject(Router);

  protected readonly playlist = computed(() => this.store.data().playlists.find((p) => p.id === this.id()) ?? null);
  /** This playlist is the one loaded in the player. */
  protected readonly current = computed(() => this.player.playlistId() === this.id());

  protected readonly name = trackName;

  protected folder(path: string): string {
    return path.slice(0, Math.max(0, path.lastIndexOf('/')));
  }

  protected playPause(): void {
    if (this.current()) this.player.toggle();
    else this.player.play(this.id());
  }

  protected drop(e: CdkDragDrop<unknown>): void {
    this.move(e.previousIndex, e.currentIndex);
  }

  /** Moves an entry (called by the drop handler); persisted through DataStore. */
  move(from: number, to: number): void {
    if (from === to) return;
    this.store.update((d) => ({
      ...d,
      playlists: d.playlists.map((p) => {
        if (p.id !== this.id()) return p;
        const entries = [...p.entries];
        moveItemInArray(entries, from, to);
        return { ...p, entries };
      }),
    }));
  }

  protected removeEntry(entryId: string): void {
    this.store.update((d) => ({
      ...d,
      playlists: d.playlists.map((p) => (p.id === this.id() ? { ...p, entries: p.entries.filter((e) => e.id !== entryId) } : p)),
    }));
  }

  protected async rename(): Promise<void> {
    const p = this.playlist();
    if (!p) return;
    const name = await this.dialogs.prompt({ title: 'Rename playlist', label: 'Name', value: p.name, okText: 'Rename' });
    if (name) this.store.update((d) => ({ ...d, playlists: d.playlists.map((x) => (x.id === p.id ? { ...x, name } : x)) }));
  }

  protected async remove(): Promise<void> {
    const p = this.playlist();
    if (!p) return;
    const ok = await this.dialogs.confirm({
      title: 'Delete playlist',
      message: `Delete "${p.name}"? The audio files stay in your library.`,
      okText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    void this.router.navigate(['/playlists']);
    this.store.update((d) => ({ ...d, playlists: d.playlists.filter((x) => x.id !== p.id) }));
  }
}
