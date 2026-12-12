import { effect, inject, signal, untracked } from '@angular/core';
import { DataStore } from '../core/data-store';
import { mediaUrl, repoint } from '../core/media';
import { NotifyService } from '../core/notify';
import { LibraryStore } from '../library/library-store';
import { Volumes } from './volumes';

// Playlists and crates share one music deck: one track at a time. A player takes the deck when it loads a track,
// which stops the other. Soundboards are not on the deck; they layer on top.
// ponytail: module state instead of a service; both players are app-wide singletons, and neither has to inject the other.
let onDeck: DeckPlayer | null = null;

/**
 * What the playlist and crate players share: one HTMLAudioElement on the music deck, its transport state (what the
 * player bar shows and drives) and the app-wide Music volume. Subclasses decide what plays and what happens when a
 * track ends or fails.
 */
export abstract class DeckPlayer {
  protected readonly store = inject(DataStore);
  protected readonly library = inject(LibraryStore);
  protected readonly notify = inject(NotifyService);
  private readonly volumes = inject(Volumes);
  protected readonly audio = new Audio();

  readonly playing = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  /** Library path of the loaded file; null when nothing is loaded. */
  readonly path = signal<string | null>(null);

  constructor() {
    const a = this.audio;
    a.addEventListener('timeupdate', () => this.currentTime.set(a.currentTime));
    a.addEventListener('durationchange', () => this.duration.set(Number.isFinite(a.duration) ? a.duration : 0));
    a.addEventListener('play', () => this.playing.set(true));
    a.addEventListener('pause', () => this.playing.set(false));
    a.addEventListener('ended', () => this.onEnded());
    a.addEventListener('error', () => {
      if (this.loaded()) this.onError(); // else it is stop() clearing the src
    });

    effect(() => {
      a.volume = this.volumes.music();
      a.muted = this.volumes.musicMuted();
    });
    // The loaded file was moved or renamed (in Ekho, or re-linked after a move outside it): follow it.
    effect(() => {
      const next = this.livePath();
      untracked(() => {
        if (next && this.path() && next !== this.path()) {
          this.path.set(next);
          repoint(a, next);
        }
      });
    });
    // A different library folder: whatever played came from the old one.
    effect(() => {
      this.store.root();
      untracked(() => this.stop());
    });
  }

  /** The loaded track's path in the data now (undefined once it is gone from it). */
  protected abstract livePath(): string | undefined;
  /** Something is loaded (playing or paused). */
  protected abstract loaded(): boolean;
  /** Forgets what is loaded (ids, queue); `stop` does the rest. */
  protected abstract unload(): void;
  /** The track played to its end (a looping element never ends). */
  protected abstract onEnded(): void;
  /** The track could not be played. */
  protected abstract onError(): void;
  /** The player bar's repeat button. */
  abstract toggleLoop(): void;

  /** Pause/resume. */
  toggle(): void {
    if (!this.loaded()) return;
    if (this.audio.paused) void this.audio.play().catch(() => {});
    else this.audio.pause();
  }

  /** The player bar's Previous: back to the start of the track (PlaylistPlayer may go to the previous track instead). */
  previous(): void {
    if (this.loaded()) this.seek(0);
  }

  seek(seconds: number): void {
    this.audio.currentTime = seconds;
    this.currentTime.set(seconds);
  }

  stop(): void {
    if (!this.loaded()) return;
    this.unload();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.path.set(null);
    this.currentTime.set(0);
    this.duration.set(0);
    this.playing.set(false);
  }

  /** Takes the deck (the other player stops) and plays the library file at `path`. */
  protected load(path: string): void {
    if (onDeck !== this) onDeck?.stop();
    onDeck = this;
    this.currentTime.set(0);
    this.path.set(path);
    this.audio.src = mediaUrl(path);
    void this.audio.play().catch(() => {}); // AbortError when a newer track replaced this one; real failures fire 'error'
  }
}
