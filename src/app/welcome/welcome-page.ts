import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DataStore } from '../core/data-store';
import { SettingsStore } from '../core/settings-store';

@Component({
  selector: 'ekho-welcome-page',
  template: `
    <div class="wrap">
      <div class="card welcome">
        <div class="wordmark gradient-text">EKHO</div>
        <p>Choose a folder of audio files. Ekho saves your playlists, soundboards and crates inside it, so they move with it.</p>
        @if (data.loadError(); as error) {
          <p class="error"><span aria-hidden="true" class="icon">error</span>{{ error }}</p>
        }
        <button class="btn primary" type="button" (click)="choose()">
          <span aria-hidden="true" class="icon">folder_open</span>Choose library folder…
        </button>
        <p>Just want to stream from the web? Open a browser tab above.</p>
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
    }
    .wordmark {
      font-size: 37.5px;
      font-weight: 700;
      letter-spacing: 0.45em;
      padding-left: 0.45em;
      filter: drop-shadow(0 0 10px color-mix(in srgb, var(--accent) 40%, transparent));
    }
    p {
      color: var(--text-dim);
      line-height: 1.5;
    }
    .error {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      color: var(--danger);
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
    if (await this.settings.chooseLibrary()) await this.router.navigateByUrl('/');
  }
}
