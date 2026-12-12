import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { CdkContextMenuTrigger, CdkMenu, CdkMenuItem } from '@angular/cdk/menu';
import { Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CollectionActions } from '../core/collection-tile';
import { DataStore } from '../core/data-store';
import { durations, loadDurations } from '../core/durations';
import { formatTime } from '../core/format-time';
import { LibraryStore } from '../library/library-store';
import { trackName } from '../core/media';
import { PluralPipe } from '../core/plural';
import { Reveal } from '../core/reveal';
import { EqBars } from '../player/eq-bars';
import { PlaylistPlayer } from '../player/playlist-player';

@Component({
  selector: 'ekho-playlist-page',
  imports: [CdkContextMenuTrigger, CdkMenu, CdkMenuItem, RouterLink, CdkDropList, CdkDrag, CdkDragHandle, EqBars, PluralPipe],
  template: `
    <div class="page">
      @if (playlist(); as p) {
        <div class="collection-head">
          <button class="icon-btn" type="button" title="All playlists" routerLink="/playlists">
            <span aria-hidden="true" class="icon">arrow_back</span>
          </button>
          <h1>
            {{ p.name }}
            <button class="icon-btn" type="button" title="Rename" (click)="actions.rename('playlists', p)">
              <span aria-hidden="true" class="icon">edit</span>
            </button>
          </h1>
          <span class="sub">
            {{ p.entries.length | plural: 'track' }}
            @if (total()) {
              · {{ fmt(total()) }}
            }
          </span>
        </div>
        <div class="toolbar">
          <button class="btn primary" [disabled]="!p.entries.length" (click)="playPause()">
            <span aria-hidden="true" class="icon filled">{{ current() && player.playing() ? 'pause' : 'play_arrow' }}</span>
            {{ current() && player.playing() ? 'Pause' : 'Play' }}
          </button>
          <button
            class="icon-btn"
            type="button"
            [class.active]="p.shuffle"
            [attr.aria-pressed]="p.shuffle"
            title="Shuffle"
            (click)="player.toggleShuffle(p.id)"
          >
            <span aria-hidden="true" class="icon">shuffle</span>
          </button>
          <button
            class="icon-btn"
            type="button"
            [class.active]="p.loop"
            [attr.aria-pressed]="p.loop"
            title="Loop"
            (click)="player.toggleLoop(p.id)"
          >
            <span aria-hidden="true" class="icon">repeat</span>
          </button>
          <span class="spacer"></span>
          <a class="btn" [routerLink]="['/library']" [queryParams]="{ addTo: 'playlist:' + p.id }"
            ><span aria-hidden="true" class="icon">add</span>Add tracks</a
          >
          <button class="btn danger" type="button" (click)="actions.remove('playlists', p, true)">
            <span aria-hidden="true" class="icon">delete</span>Delete
          </button>
        </div>

        @if (p.entries.length) {
          <div class="list" cdkDropList (cdkDropListDropped)="drop($event)">
            @for (e of p.entries; track e.id; let i = $index) {
              @let missing = library.isMissing(e.path);
              <div
                class="row"
                cdkDrag
                [cdkContextMenuTriggerFor]="menu"
                [attr.data-reveal]="e.id"
                [class.playing]="current() && player.entryId() === e.id"
                [class.missing]="missing"
                [attr.title]="missing ? 'Missing from the library: ' + e.path : null"
                tabindex="0"
                aria-keyshortcuts="Enter"
                (dblclick)="!$any($event.target).closest('button') && player.play(p.id, e.id)"
                (keydown.enter)="$event.target === $event.currentTarget && player.play(p.id, e.id)"
              >
                <span class="grip" cdkDragHandle><span aria-hidden="true" class="icon">drag_indicator</span></span>
                <span class="pos mono">
                  @if (current() && player.entryId() === e.id) {
                    <ekho-eq-bars class="eq" [playing]="player.playing()" />
                  } @else {
                    {{ i + 1 }}
                  }
                </span>
                <span class="title" [attr.title]="missing ? null : e.path">{{ name(e.path) }}</span>
                @if (seconds(e.path); as s) {
                  <span class="time mono">{{ fmt(s) }}</span>
                }
                <button class="icon-btn" title="Remove from playlist" (click)="removeEntry(e.id)">
                  <span aria-hidden="true" class="icon">close</span>
                </button>
              </div>
              <ng-template #menu>
                <div class="menu" cdkMenu>
                  @if (!library.isMissing(e.path)) {
                    <button class="menu-item" type="button" cdkMenuItem (cdkMenuItemTriggered)="reveal.inLibrary(e.path)">
                      <span aria-hidden="true" class="icon">library_music</span>Show in library
                    </button>
                  }
                  <button class="menu-item danger" type="button" cdkMenuItem (cdkMenuItemTriggered)="removeEntry(e.id)">
                    <span aria-hidden="true" class="icon">playlist_remove</span>Remove from playlist
                  </button>
                </div>
              </ng-template>
            }
          </div>
        } @else {
          <div class="empty-state">
            <span aria-hidden="true" class="icon">library_music</span>
            <p>This playlist is empty. Add tracks from your library.</p>
            <a class="btn primary" [routerLink]="['/library']" [queryParams]="{ addTo: 'playlist:' + p.id }"
              ><span aria-hidden="true" class="icon">add</span>Add tracks</a
            >
          </div>
        }
      } @else {
        <div class="empty-state">
          <span aria-hidden="true" class="icon">search_off</span>
          <p>Playlist not found.</p>
          <a class="btn" routerLink="/playlists">Back to playlists</a>
        </div>
      }
    </div>
  `,
  styles: `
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
      border: 1px solid transparent; // accent while playing, danger when missing
      border-radius: 8px;
      background: var(--bg-2);
      &:hover {
        background: var(--bg-tray);
      }
      &.playing {
        border-color: color-mix(in srgb, var(--accent) 55%, transparent);
        background: color-mix(in srgb, var(--accent) 10%, var(--bg-2));
        .title {
          color: var(--accent);
        }
      }
      // Faded contents and a half-strength red border, like every missing track: the row itself keeps full opacity, so its
      // focus ring does too.
      &.missing {
        border-color: color-mix(in srgb, var(--danger) 50%, transparent);
        > * {
          opacity: 0.5;
        }
        .title {
          text-decoration: line-through;
        }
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
      color: var(--accent);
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
    .time {
      color: var(--text-dim);
      font-size: 12.5px;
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

  protected readonly reveal = inject(Reveal);
  protected readonly store = inject(DataStore);
  protected readonly player = inject(PlaylistPlayer);
  protected readonly library = inject(LibraryStore);
  protected readonly actions = inject(CollectionActions);

  protected readonly playlist = computed(() => this.store.data().playlists.find((p) => p.id === this.id()) ?? null);
  /** This playlist is the one loaded in the player. */
  protected readonly current = computed(() => this.player.playlistId() === this.id());

  protected readonly name = trackName;
  protected readonly fmt = formatTime;
  protected readonly total = computed(() => (this.playlist()?.entries ?? []).reduce((sum, e) => sum + this.seconds(e.path), 0));

  constructor() {
    effect(() =>
      loadDurations(
        this.store.root(),
        (this.playlist()?.entries ?? []).map((e) => e.path).filter((path) => !this.library.isMissing(path)),
      ),
    );
  }

  /** A track's length, 0 while it's unread or its file is missing. */
  protected seconds(path: string): number {
    return this.library.isMissing(path) ? 0 : (durations().get(path) ?? 0);
  }

  protected playPause(): void {
    if (this.current()) this.player.toggle();
    else this.player.play(this.id());
  }

  protected drop(e: CdkDragDrop<unknown>): void {
    const { previousIndex: from, currentIndex: to } = e;
    if (from === to) return;
    this.store.updatePlaylist(this.id(), (p) => {
      const entries = [...p.entries];
      moveItemInArray(entries, from, to);
      return { ...p, entries };
    });
  }

  protected removeEntry(entryId: string): void {
    this.store.updatePlaylist(this.id(), (p) => ({ ...p, entries: p.entries.filter((e) => e.id !== entryId) }));
  }
}
