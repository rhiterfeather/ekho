import { Component, inject } from '@angular/core';
import { looksVirtual } from '../../../shared/audio';
import type { AudioInput } from '../../../shared/settings';
import { Reorder } from '../core/reorder';
import { AudioDevicesService } from './audio-devices';

/** Sidebar INPUTS list: the input devices mixed in, with mute (the icon) and volume; drag to reorder. Set up in Settings > Audio. */
@Component({
  selector: 'echo-input-list',
  imports: [Reorder],
  template: `
    @for (i of audio.inputs(); track i.deviceId) {
      @let state = audio.state(i);
      @let cable = looksVirtual(i.label);
      <div class="item" [class.muted]="i.muted" [title]="title(i, state)" [echoReorder]="i.deviceId" (moved)="audio.move($event, i.deviceId)">
        <span class="led" [class.on]="state === 'ok' && !i.muted" [class.error]="!!state && state !== 'ok'"></span>
        <button type="button" class="mute" [attr.aria-pressed]="i.muted" [title]="i.muted ? 'Unmute' : 'Mute'" (click)="audio.patch(i.deviceId, { muted: !i.muted })">
          <!-- Muted: the same icon, crossed out (Material has mic_off; the cable gets a drawn slash). -->
          <span aria-hidden="true" class="icon" [class.slashed]="i.muted && cable">{{ cable ? 'cable' : i.muted ? 'mic_off' : 'mic' }}</span>
        </button>
        <span class="name">{{ i.name ?? i.label }}</span>
        <input
          class="slider vol"
          type="range"
          min="0"
          max="1"
          step="0.01"
          [attr.aria-label]="(i.name ?? i.label) + ' volume'"
          [value]="i.volume"
          [style.--p]="i.volume * 100 + '%'"
          #vol
          (input)="vol.style.setProperty('--p', +vol.value * 100 + '%'); audio.previewVolume(i.deviceId, +vol.value)"
          (change)="audio.patch(i.deviceId, { volume: +vol.value })"
        />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      padding: 0 8px;
    }
    /* The led and mute button span both lines, centered between the name and the volume slider under it. */
    .item {
      display: grid;
      grid-template-columns: auto auto 1fr;
      grid-template-areas: 'led mute name' 'led mute vol';
      align-items: center;
      column-gap: 8px;
      row-gap: 2px;
      padding: 5px 12px 6px;
      border-radius: 7px;
      color: var(--text-dim);
      cursor: grab; /* drag to reorder; the mute button and slider keep their own cursors */
      &:hover {
        background: var(--bg-3);
        color: var(--text);
      }
      &.muted {
        color: var(--text-faint);
        .vol {
          opacity: 0.5;
        }
      }
    }
    .mute {
      display: grid;
      place-items: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text-faint);
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
        color: var(--text);
      }
      .icon {
        font-size: 17px;
      }
    }
    .led {
      grid-area: led;
    }
    .mute {
      grid-area: mute;
    }
    .name {
      grid-area: name;
    }
    .vol {
      grid-area: vol;
      width: 100%;
    }
    .slashed {
      position: relative;
      &::after {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: 50%;
        width: 2px;
        border-radius: 1px;
        background: currentColor;
        transform: translateX(-50%) rotate(-45deg);
      }
    }
    .name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class InputList {
  protected readonly audio = inject(AudioDevicesService);
  protected readonly looksVirtual = looksVirtual;

  protected title(i: AudioInput, state: string | undefined): string {
    const status = state === 'missing' ? 'not connected' : state && state !== 'ok' ? state : i.muted ? 'muted' : 'mixed in';
    return i.name ? `${i.name} (${i.label}): ${status}` : `${i.label}: ${status}`;
  }
}
