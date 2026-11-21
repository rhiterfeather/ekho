import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { DataStore } from '../core/data-store';
import { DialogService } from '../core/dialogs';

export interface AddToDialogData {
  kind: 'playlist' | 'soundboard';
  count: number;
}

/** Pick an existing playlist/soundboard or create one. Closes with its id (undefined when cancelled). */
@Component({
  selector: 'echo-add-to-dialog',
  host: { class: 'echo-dialog-body' },
  template: `
    <h2>Add {{ opts.count }} {{ opts.count === 1 ? 'track' : 'tracks' }} to {{ playlist ? 'a playlist' : 'a soundboard' }}</h2>
    <div class="list">
      @for (t of targets(); track t.id) {
        <button class="item" type="button" (click)="ref.close(t.id)">
          <span class="icon">{{ playlist ? 'queue_music' : 'grid_view' }}</span>
          <span class="name">{{ t.name }}</span>
          <span class="badge">{{ t.count }}</span>
        </button>
      } @empty {
        <p class="message">{{ playlist ? 'No playlists yet.' : 'No soundboards yet.' }}</p>
      }
    </div>
    <div class="buttons">
      <button class="btn" type="button" (click)="create()">
        <span class="icon">add</span>{{ playlist ? 'New playlist…' : 'New soundboard…' }}
      </button>
      <span class="grow"></span>
      <button class="btn" type="button" (click)="ref.close()">Cancel</button>
    </div>
  `,
  styles: `
    .list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 280px;
      overflow: auto;
      padding: 4px;
      background: var(--bg-1);
      border: 1px solid var(--border);
      border-radius: 8px;
    }
    .item {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 34px;
      padding: 0 10px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
      }
      .icon {
        color: var(--neon-cyan);
      }
      .name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .list .message {
      padding: 12px;
      text-align: center;
    }
    .grow {
      flex: 1;
    }
  `,
})
export class AddToDialog {
  protected readonly opts = inject<AddToDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<string | undefined>>(DialogRef);
  private readonly data = inject(DataStore);
  private readonly dialogs = inject(DialogService);
  protected readonly playlist = this.opts.kind === 'playlist';

  protected readonly targets = computed(() => {
    const d = this.data.data();
    return this.playlist
      ? d.playlists.map((p) => ({ id: p.id, name: p.name, count: p.entries.length }))
      : d.soundboards.map((b) => ({ id: b.id, name: b.name, count: b.sounds.length }));
  });

  protected async create(): Promise<void> {
    const name = await this.dialogs.prompt({
      title: this.playlist ? 'New playlist' : 'New soundboard',
      label: 'Name',
      okText: 'Create',
    });
    if (name) this.ref.close(this.playlist ? this.data.createPlaylist(name) : this.data.createSoundboard(name));
  }
}
