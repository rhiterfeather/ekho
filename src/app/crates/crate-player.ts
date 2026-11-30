import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DataStore } from '../core/data-store';
import { mediaUrl, trackName } from '../core/media';
import { NotifyService } from '../core/notify';
import { LibraryStore } from '../library/library-store';
import { claimDeck } from '../player/music-deck';

/** Plays one crate track at a time on the music deck it shares with the playlist player. */
@Injectable({ providedIn: 'root' })
export class CratePlayer {
  private readonly store = inject(DataStore);
  private readonly library = inject(LibraryStore);
  private readonly notify = inject(NotifyService);
  private readonly audio = new Audio();
  private readonly release = () => this.stop();

  readonly crateId = signal<string | null>(null);
  readonly trackId = signal<string | null>(null);
  readonly playing = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly muted = signal(false);

  readonly crate = computed(() => this.store.data().crates.find((c) => c.id === this.crateId()) ?? null);
  /** The loaded track; null when nothing from a crate is on the deck. */
  readonly track = computed(() => this.crate()?.tracks.find((t) => t.id === this.trackId()) ?? null);
  readonly title = computed(() => {
    const t = this.track();
    return t ? trackName(t.path) : null;
  });

  constructor() {
    const a = this.audio;
    a.addEventListener('timeupdate', () => this.currentTime.set(a.currentTime));
    a.addEventListener('durationchange', () => this.duration.set(Number.isFinite(a.duration) ? a.duration : 0));
    a.addEventListener('play', () => this.playing.set(true));
    a.addEventListener('pause', () => this.playing.set(false));
    a.addEventListener('ended', () => this.stop()); // only without loop: a looping element never ends
    a.addEventListener('error', () => {
      if (!this.trackId()) return; // stop() clearing the src fires an error too
      this.notify.error(`Could not play "${this.title()}".`);
      this.stop();
    });

    // Volume and loop apply live; the track or crate going away stops playback.
    effect(() => {
      const c = this.crate(), t = this.track();
      a.volume = c?.volume ?? 1;
      a.loop = t?.loop ?? false;
      if (!t) untracked(() => this.stop());
    });
    effect(() => (a.muted = this.muted()));
    // Library switch
    effect(() => {
      this.store.root();
      untracked(() => this.stop());
    });
  }

  isCurrent(trackId: string): boolean {
    return this.trackId() === trackId;
  }

  play(crateId: string, trackId: string): void {
    const t = this.store.data().crates.find((c) => c.id === crateId)?.tracks.find((x) => x.id === trackId);
    if (!t) return;
    if (this.library.isMissing(t.path)) {
      this.notify.error(`"${trackName(t.path)}" is missing from the library.`);
      return;
    }
    claimDeck(this.release); // a playing playlist stops
    this.crateId.set(crateId);
    this.trackId.set(trackId);
    this.currentTime.set(0);
    this.audio.src = mediaUrl(t.path);
    void this.audio.play().catch(() => {}); // AbortError when a newer track replaced this one; real failures fire 'error'
  }

  /** Row/pin click: the current track stops, any other track replaces it. */
  toggleTrack(crateId: string, trackId: string): void {
    if (this.isCurrent(trackId)) this.stop();
    else this.play(crateId, trackId);
  }

  /** Pause/resume. */
  toggle(): void {
    if (!this.trackId()) return;
    if (this.audio.paused) void this.audio.play().catch(() => {});
    else this.audio.pause();
  }

  /** Loop of the current track (the player bar's repeat button). */
  toggleLoop(): void {
    const id = this.trackId(), crateId = this.crateId();
    if (id && crateId) this.store.updateCrate(crateId, (c) => ({ ...c, tracks: c.tracks.map((t) => (t.id === id ? { ...t, loop: !t.loop } : t)) }));
  }

  setVolume(v: number): void {
    const crateId = this.crateId();
    if (crateId) this.store.updateCrate(crateId, (c) => ({ ...c, volume: Math.min(1, Math.max(0, v)) }));
  }

  seek(seconds: number): void {
    this.audio.currentTime = seconds;
    this.currentTime.set(seconds);
  }

  stop(): void {
    if (!this.crateId() && !this.trackId()) return;
    this.crateId.set(null);
    this.trackId.set(null);
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.currentTime.set(0);
    this.duration.set(0);
    this.playing.set(false);
  }
}
