import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import type { Playlist } from '../../../shared/data';
import { trackName } from '../core/media';
import { DeckPlayer } from './music-deck';
import { EMPTY_QUEUE, advance, rebuild, retreat, start, track, type QueueCtx, type QueueState } from './playlist-queue';

/** The one playlist player, on the music deck; the play order comes from playlist-queue.ts. */
@Injectable({ providedIn: 'root' })
export class PlaylistPlayer extends DeckPlayer {
  readonly playlistId = signal<string | null>(null);
  readonly entryId = signal<string | null>(null);

  readonly playlist = computed(() => this.store.data().playlists.find((p) => p.id === this.playlistId()) ?? null);
  /** From the loaded path: the playing entry may have been removed from the playlist (it plays on). */
  readonly title = computed(() => {
    const path = this.path();
    return path ? trackName(path) : null;
  });

  private queue: QueueState = EMPTY_QUEUE;
  private failed = new Set<string>();
  private dir: 1 | -1 = 1;

  constructor() {
    super();
    // Edits while playing: remember where the current entry sits; deleting the playlist stops playback.
    effect(() => {
      const p = this.playlist();
      untracked(() => {
        if (this.playlistId() && !p) this.stop();
        else if (p)
          this.queue = track(
            this.queue,
            p.entries.map((e) => e.id),
          );
      });
    });
  }

  /** Nothing playable leaves whatever is playing alone. */
  play(playlistId: string, entryId?: string): void {
    const p = this.byId(playlistId);
    if (!p) return;
    const entry = p.entries.find((e) => e.id === entryId);
    if (entry && this.library.isMissing(entry.path)) {
      this.notify.error(`"${trackName(entry.path)}" is missing from the library.`); // not the next track instead
      return;
    }
    const failed = this.failed;
    this.failed = new Set(); // starting again retries tracks that failed to load
    const q = start(this.ctx(p), entryId);
    if (!q) {
      this.failed = failed; // the playing playlist still skips what failed
      this.notify.error(p.entries.length ? 'None of the tracks in this playlist can be played.' : 'This playlist is empty.');
      return;
    }
    this.dir = 1;
    this.playlistId.set(playlistId); // before apply(), which reads the playlist
    this.apply(q);
  }

  /** Skip forward (button, track end, or load error); stops when there is nothing left. */
  next(): void {
    const p = this.playlist();
    if (!p || !this.queue.cur) return;
    this.dir = 1;
    const ctx = this.ctx(p);
    const q = advance(this.queue, ctx);
    if (q) this.apply(q);
    else {
      const allBad = ctx.ids.length > 0 && !ctx.ids.some(ctx.ok);
      this.stop();
      if (allBad) this.notify.error('None of the tracks in this playlist can be played.');
    }
  }

  override previous(): void {
    const p = this.playlist();
    if (!p || !this.queue.cur) return;
    this.dir = -1;
    const r = retreat(this.queue, this.ctx(p), this.audio.currentTime);
    if (r.restart) this.seek(0);
    else this.apply(r.state);
  }

  toggleLoop(id = this.playlistId()): void {
    const p = this.byId(id);
    if (p) this.patch(id, { loop: !p.loop });
  }

  toggleShuffle(id = this.playlistId()): void {
    const p = this.byId(id);
    if (!p) return;
    this.patch(id, { shuffle: !p.shuffle });
    if (id === this.playlistId()) this.queue = rebuild(this.queue, this.ctx(this.byId(id)!)); // the current track keeps playing
  }

  protected livePath(): string | undefined {
    return this.playlist()?.entries.find((e) => e.id === this.entryId())?.path;
  }

  protected loaded(): boolean {
    return this.playlistId() !== null || this.entryId() !== null;
  }

  protected unload(): void {
    this.playlistId.set(null);
    this.entryId.set(null);
    this.queue = EMPTY_QUEUE;
  }

  protected onEnded(): void {
    this.next();
  }

  protected onError(): void {
    const id = this.entryId();
    const p = this.playlist();
    if (!id || !p) return;
    this.failed.add(id);
    if (this.dir === 1) return this.next();
    const r = retreat(this.queue, this.ctx(p), 0);
    if (r.restart) this.next();
    else this.apply(r.state);
  }

  private byId(id: string | null): Playlist | null {
    return this.store.data().playlists.find((p) => p.id === id) ?? null;
  }

  private patch(id: string | null, change: Partial<Playlist>): void {
    if (id) this.store.updatePlaylist(id, (p) => ({ ...p, ...change }));
  }

  private ctx(p: Playlist): QueueCtx {
    const path = new Map(p.entries.map((e) => [e.id, e.path]));
    return {
      ids: p.entries.map((e) => e.id),
      ok: (id) => !this.failed.has(id) && !this.library.isMissing(path.get(id) ?? ''),
      loop: p.loop,
      shuffle: p.shuffle,
      rand: Math.random,
    };
  }

  private apply(q: QueueState): void {
    const path = this.playlist()?.entries.find((e) => e.id === q.cur)?.path;
    if (!path) return this.stop();
    this.queue = q;
    this.entryId.set(q.cur);
    this.load(path); // a crate track stops
  }
}
