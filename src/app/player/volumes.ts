import { Injectable, inject, linkedSignal, signal } from '@angular/core';
import { SettingsStore } from '../core/settings-store';

/** The app-wide Music (playlists + crates) and Sounds (soundboards) volumes. Volumes are saved; mute lasts for the session. */
@Injectable({ providedIn: 'root' })
export class Volumes {
  private readonly settings = inject(SettingsStore);

  /** 0..1, live while the slider is dragged; `save` persists it. */
  readonly music = linkedSignal(() => this.settings.settings()?.musicVolume ?? 1);
  readonly sounds = linkedSignal(() => this.settings.settings()?.soundsVolume ?? 1);
  readonly musicMuted = signal(false);
  readonly soundsMuted = signal(false);

  /** Slider released. */
  save(): void {
    void this.settings.set({ musicVolume: this.music(), soundsVolume: this.sounds() });
  }
}
