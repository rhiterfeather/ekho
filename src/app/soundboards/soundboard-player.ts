import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DataStore } from '../core/data-store';
import { mediaUrl, repoint, trackName } from '../core/media';
import { NotifyService } from '../core/notify';
import { LibraryStore } from '../library/library-store';
import { Volumes } from '../player/volumes';

interface PlayingSound {
  soundId: string;
  boardId: string;
  path: string;
  name: string;
  boardName: string;
  /** 0..1 */
  progress: number;
  loop: boolean;
}

/** Plays soundboard sounds: one HTMLAudioElement per playing sound, any number at once, across boards. */
@Injectable({ providedIn: 'root' })
export class SoundboardPlayer {
  private readonly store = inject(DataStore);
  private readonly library = inject(LibraryStore);
  private readonly notify = inject(NotifyService);
  private readonly volumes = inject(Volumes);

  private readonly els = new Map<string, HTMLAudioElement>();
  /** soundId -> the library path its element loaded. */
  private readonly paths = new Map<string, string>();
  /** soundId -> boardId, in start order. */
  private readonly active = signal<{ soundId: string; boardId: string }[]>([]);
  private readonly progress = signal<Record<string, number>>({});
  private ticker: ReturnType<typeof setInterval> | undefined;

  readonly playing = computed<PlayingSound[]>(() => {
    const progress = this.progress();
    const boards = this.store.data().soundboards;
    return this.active().flatMap(({ soundId, boardId }) => {
      const board = boards.find((b) => b.id === boardId);
      const sound = board?.sounds.find((s) => s.id === soundId);
      return board && sound
        ? [
            {
              soundId,
              boardId,
              path: sound.path,
              name: trackName(sound.path),
              boardName: board.name,
              progress: progress[soundId] ?? 0,
              loop: sound.loop,
            },
          ]
        : [];
    });
  });

  constructor() {
    // Keep live elements in sync with the data: loop and volume apply immediately; removed sounds/boards stop.
    effect(() => {
      const boards = this.store.data().soundboards;
      const master = this.volumes.sounds(),
        muted = this.volumes.soundsMuted();
      for (const { soundId, boardId } of this.active()) {
        const board = boards.find((b) => b.id === boardId);
        const sound = board?.sounds.find((s) => s.id === soundId);
        if (!board || !sound) {
          this.stop(soundId);
          continue;
        }
        const el = this.els.get(soundId);
        if (el) {
          // Moved or renamed while playing: the old URL 404s on the next loop or seek.
          if (this.paths.get(soundId) !== sound.path) {
            this.paths.set(soundId, sound.path);
            repoint(el, sound.path);
          }
          el.loop = sound.loop;
          el.volume = clamp(sound.volume * master);
          el.muted = muted;
        }
      }
    });
    // A different library folder: everything stops.
    let root = this.store.root();
    effect(() => {
      const next = this.store.root();
      if (next !== root) untracked(() => this.stopAll()); // stopAll reads `active`: not a dependency
      root = next;
    });
  }

  isPlaying(soundId: string): boolean {
    return this.active().some((a) => a.soundId === soundId);
  }

  /** 0..1 progress of a playing sound (read it only for playing sounds). */
  progressOf(soundId: string): number {
    return this.progress()[soundId] ?? 0;
  }

  playingOnBoard(boardId: string): number {
    return this.active().filter((a) => a.boardId === boardId).length;
  }

  toggle(boardId: string, soundId: string): void {
    if (this.isPlaying(soundId)) return this.stop(soundId);
    const board = this.store.data().soundboards.find((b) => b.id === boardId);
    const sound = board?.sounds.find((s) => s.id === soundId);
    if (!board || !sound) return;
    const name = trackName(sound.path);
    if (this.library.isMissing(sound.path)) {
      this.notify.error(`"${name}" is missing from the library.`);
      return;
    }
    const el = new Audio(mediaUrl(sound.path));
    el.loop = sound.loop;
    el.volume = clamp(sound.volume * this.volumes.sounds());
    el.muted = this.volumes.soundsMuted();
    el.addEventListener('ended', () => this.stop(soundId));
    el.addEventListener('error', () => {
      if (this.els.get(soundId) !== el) return; // stop() clearing the src, not a real failure
      this.notify.error(`Could not play "${name}".`);
      this.stop(soundId);
    });
    this.els.set(soundId, el);
    this.paths.set(soundId, sound.path);
    this.active.update((a) => [...a, { soundId, boardId }]);
    el.play().catch((err: unknown) => {
      if (this.els.get(soundId) !== el) return; // stopped meanwhile (AbortError)
      this.notify.error(`Could not play "${name}": ${err instanceof Error ? err.message : err}`);
      this.stop(soundId);
    });
    // ponytail: a 80 ms timer instead of requestAnimationFrame, which hidden windows throttle; smooth enough for a thin bar.
    this.ticker ??= setInterval(() => this.tick(), 80);
  }

  stop(soundId: string): void {
    const el = this.els.get(soundId);
    if (el) {
      this.els.delete(soundId);
      this.paths.delete(soundId);
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    this.active.update((a) => (a.some((x) => x.soundId === soundId) ? a.filter((x) => x.soundId !== soundId) : a));
    this.progress.update(({ [soundId]: _gone, ...rest }) => rest);
    if (!this.els.size && this.ticker) {
      clearInterval(this.ticker);
      this.ticker = undefined;
    }
  }

  stopBoard(boardId: string): void {
    for (const a of this.active()) if (a.boardId === boardId) this.stop(a.soundId);
  }

  stopAll(): void {
    for (const a of this.active()) this.stop(a.soundId);
  }

  private tick(): void {
    const next: Record<string, number> = {};
    for (const [id, el] of this.els) next[id] = el.duration > 0 && isFinite(el.duration) ? el.currentTime / el.duration : 0;
    this.progress.set(next);
  }
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
