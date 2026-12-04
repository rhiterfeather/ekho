import { Injectable, computed, effect, signal, untracked } from '@angular/core';
import { trackName } from '../core/media';
import { DeckPlayer } from '../player/music-deck';

/** Plays one crate track at a time on the music deck it shares with the playlist player. */
@Injectable({ providedIn: 'root' })
export class CratePlayer extends DeckPlayer {
  readonly crateId = signal<string | null>(null);
  readonly trackId = signal<string | null>(null);

  readonly crate = computed(() => this.store.data().crates.find((c) => c.id === this.crateId()) ?? null);
  /** The loaded track; null when nothing from a crate is on the deck. */
  readonly track = computed(() => this.crate()?.tracks.find((t) => t.id === this.trackId()) ?? null);
  readonly title = computed(() => {
    const t = this.track();
    return t ? trackName(t.path) : null;
  });

  constructor() {
    super();
    // Loop applies live; the track or crate going away stops playback.
    effect(() => {
      const t = this.track();
      this.audio.loop = t?.loop ?? false;
      if (!t) untracked(() => this.stop());
    });
  }

  isCurrent(trackId: string): boolean {
    return this.trackId() === trackId;
  }

  play(crateId: string, trackId: string): void {
    const t = this.store
      .data()
      .crates.find((c) => c.id === crateId)
      ?.tracks.find((x) => x.id === trackId);
    if (!t) return;
    if (this.library.isMissing(t.path)) {
      this.notify.error(`"${trackName(t.path)}" is missing from the library.`);
      return;
    }
    this.crateId.set(crateId);
    this.trackId.set(trackId);
    this.load(t.path); // a playing playlist stops
  }

  /** Row/pin click: the current track stops, any other track replaces it. */
  toggleTrack(crateId: string, trackId: string): void {
    if (this.isCurrent(trackId)) this.stop();
    else this.play(crateId, trackId);
  }

  /** Loop of the current track. */
  toggleLoop(): void {
    const t = this.track(),
      crateId = this.crateId();
    if (t && crateId) this.store.patchCrateTrack(crateId, t.id, { loop: !t.loop });
  }

  protected livePath(): string | undefined {
    return this.track()?.path;
  }

  protected loaded(): boolean {
    return this.trackId() !== null;
  }

  protected unload(): void {
    this.crateId.set(null);
    this.trackId.set(null);
  }

  protected onEnded(): void {
    this.stop();
  }

  protected onError(): void {
    this.notify.error(`Could not play "${this.title()}".`);
    this.stop();
  }
}
