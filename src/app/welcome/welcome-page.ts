import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DataStore } from '../core/data-store';
import { SettingsStore } from '../core/settings-store';

@Component({
  selector: 'echo-welcome-page',
  template: `
    <div class="wrap">
      <div class="card welcome">
        <div class="wordmark">ECHO</div>
        <p>
          Echo mirrors the audio files and folders inside the folder you choose. Playlists, soundboards and
          tags are saved next to them, so your library travels with the folder.
        </p>
        @if (data.loadError(); as error) {
          <p class="error"><span class="icon">error</span>{{ error }}</p>
        }
        <button class="btn primary" type="button" (click)="choose()">
          <span class="icon">folder_open</span>Choose library folder…
        </button>
      </div>
    </div>
  `,
  styles: `
    .wrap {
      display: grid;
      place-items: center;
      min-height: 100%;
      padding: 24px;
    }
    .welcome {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 18px;
      width: 480px;
      max-width: 100%;
      padding: 36px 40px;
      text-align: center;
      box-shadow: 0 0 40px color-mix(in srgb, var(--neon-cyan) 8%, transparent);
    }
    .wordmark {
      font-size: 34px;
      font-weight: 800;
      letter-spacing: 0.4em;
      padding-left: 0.4em;
      background: linear-gradient(90deg, var(--neon-cyan), var(--neon-magenta));
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      filter: drop-shadow(0 0 10px color-mix(in srgb, var(--neon-cyan) 40%, transparent));
    }
    p {
      color: var(--text-dim);
      line-height: 1.5;
    }
    .error {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      color: var(--neon-red);
      text-align: left;
      user-select: text;
    }
  `,
})
export class WelcomePage {
  protected readonly data = inject(DataStore);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);

  protected async choose(): Promise<void> {
    if (await this.settings.chooseLibrary()) await this.router.navigateByUrl('/library');
  }
}
