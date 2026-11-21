import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Playlist } from '../../../shared/data';
import { DataStore } from '../core/data-store';
import { mediaUrl, trackName } from '../core/media';
import { NotifyService } from '../core/notify';
import { LibraryStore } from '../library/library-store';
import { EMPTY_QUEUE, advance, rebuild, retreat, start, track, type QueueCtx, type QueueState } from './playlist-queue';

/** The one playlist player: a single HTMLAudioElement; the play order comes from playlist-queue.ts. */
@Injectable({ providedIn: 'root' })
export class PlaylistPlayer {
  private readonly store = inject(DataStore);
  private readonly library = inject(LibraryStore);
  private readonly notify = inject(NotifyService);
  private readonly audio = new Audio();

  readonly playlistId = signal<string | null>(null);
  readonly entryId = signal<string | null>(null);
  readonly playing = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly muted = signal(false);

  readonly playlist = computed(() => this.store.data().playlists.find((p) => p.id === this.playlistId()) ?? null);
  readonly currentPath = computed(() => this.playlist()?.entries.find((e) => e.id === this.entryId())?.path ?? null);
  readonly title = computed(() => {
    const p = this.currentPath();
    return p ? trackName(p) : null;
  });

  private queue: QueueState = EMPTY_QUEUE;
  private failed = new Set<string>();
  private dir: 1 | -1 = 1;

  constructor() {
    const a = this.audio;
    a.addEventListener('timeupdate', () => this.currentTime.set(a.currentTime));
    a.addEventListener('durationchange', () => this.duration.set(Number.isFinite(a.duration) ? a.duration : 0));
    a.addEventListener('play', () => this.playing.set(true));
    a.addEventListener('pause', () => this.playing.set(false));
    a.addEventListener('ended', () => this.go(1));
    a.addEventListener('error', () => this.onError());

    effect(() => {
      const p = this.playlist();
      a.volume = p?.volume ?? 1;
    });
    effect(() => (a.muted = this.muted()));
    // Edits while playing: remember where the current entry sits; deleting the playlist stops playback.
    effect(() => {
      const p = this.playlist();
      untracked(() => {
        if (this.playlistId() && !p) this.stop();
        else if (p) this.queue = track(this.queue, p.entries.map((e) => e.id));
      });
    });
    // Library switch
    effect(() => {
      this.store.root();
      untracked(() => this.stop());
    });
  }

  play(playlistId: string, entryId?: string): void {
    const p = this.store.data().playlists.find((x) => x.id === playlistId);
    if (!p) return;
    this.failed.clear();
    this.dir = 1;
    this.playlistId.set(playlistId); // before ctx() so it reads the right playlist
    const q = start(this.ctx(p), entryId);
    if (!q) {
      this.stop();
      this.notify.error(p.entries.length ? 'None of the tracks in this playlist can be played.' : 'This playlist is empty.');
      return;
    }
    this.apply(q);
  }

  toggle(): void {
    if (!this.entryId()) return;
    if (this.audio.paused) void this.audio.play().catch(() => {});
    else this.audio.pause();
  }

  next(): void {
    this.go(1);
  }

  previous(): void {
    const p = this.playlist();
    if (!p || !this.queue.cur) return;
    this.dir = -1;
    const r = retreat(this.queue, this.ctx(p), this.audio.currentTime);
    if (r.restart) this.seek(0);
    else this.apply(r.state);
  }

  seek(seconds: number): void {
    this.audio.currentTime = seconds;
    this.currentTime.set(seconds);
  }

  /** Sets a playlist's volume (default: the playing one). */
  setVolume(v: number, id = this.playlistId()): void {
    this.patch(id, { volume: Math.min(1, Math.max(0, v)) });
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

  stop(): void {
    if (!this.playlistId() && !this.entryId()) return;
    this.playlistId.set(null);
    this.entryId.set(null);
    this.queue = EMPTY_QUEUE;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.currentTime.set(0);
    this.duration.set(0);
    this.playing.set(false);
  }

  /** True when a scan arrived and the file is not in it. */
  isMissing(path: string): boolean {
    return this.library.scan() !== null && !this.library.hasFile(path);
  }

  private byId(id: string | null): Playlist | null {
    return this.store.data().playlists.find((p) => p.id === id) ?? null;
  }

  private patch(id: string | null, change: Partial<Playlist>): void {
    this.store.update((d) => ({ ...d, playlists: d.playlists.map((p) => (p.id === id ? { ...p, ...change } : p)) }));
  }

  private ctx(p: Playlist): QueueCtx {
    const path = new Map(p.entries.map((e) => [e.id, e.path]));
    return {
      ids: p.entries.map((e) => e.id),
      ok: (id) => !this.failed.has(id) && !this.isMissing(path.get(id) ?? ''),
      loop: p.loop,
      shuffle: p.shuffle,
      rand: Math.random,
    };
  }

  /** Skip forward (button, track end, or load error); stops when there is nothing left. */
  private go(dir: 1 | -1): void {
    const p = this.playlist();
    if (!p || !this.queue.cur) return;
    this.dir = dir;
    const ctx = this.ctx(p);
    const q = advance(this.queue, ctx);
    if (q) this.apply(q);
    else {
      const allBad = ctx.ids.length > 0 && !ctx.ids.some(ctx.ok);
      this.stop();
      if (allBad) this.notify.error('None of the tracks in this playlist can be played.');
    }
  }

  private onError(): void {
    const id = this.entryId();
    const p = this.playlist();
    if (!id || !p) return;
    this.failed.add(id);
    if (this.dir === 1) return this.go(1);
    const r = retreat(this.queue, this.ctx(p), 0);
    if (r.restart) this.go(1);
    else this.apply(r.state);
  }

  private apply(q: QueueState): void {
    const p = this.playlist();
    const path = p?.entries.find((e) => e.id === q.cur)?.path;
    if (!path) return this.stop();
    this.queue = q;
    this.entryId.set(q.cur);
    this.currentTime.set(0);
    this.audio.src = mediaUrl(path);
    void this.audio.play().catch(() => {}); // AbortError when a newer track replaced this one
  }
}
