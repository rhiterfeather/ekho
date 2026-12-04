import { Component, computed, inject } from '@angular/core';
import { findDevice } from '../../../shared/audio';
import type { AudioInput } from '../../../shared/settings';
import { DialogService } from '../core/dialogs';
import { SettingsStore } from '../core/settings-store';
import { AudioDevicesService } from './audio-devices';

/** Settings page: the device This Computer output plays on, and the input devices mixed into everything Echo plays. */
@Component({
  selector: 'echo-audio-settings',
  template: `
    <section class="card">
      <h2>Audio</h2>

      <h3 class="eyebrow">This Computer output plays on</h3>
      <select class="input wide" aria-label="This Computer output plays on" #out (change)="pickOutput(out.value)">
        <option value="" [selected]="!saved()">System default</option>
        @for (d of audio.devices().outputs; track d.id) {
          <option [value]="d.id" [selected]="d.id === current()?.id">{{ d.label }}</option>
        }
        @if (saved() && !current()) {
          <option value="" disabled hidden selected>{{ saved()!.label }} (not connected: using the system default)</option>
        }
      </select>
      <p class="note">
        To use Echo as a microphone in other apps (OBS, Zoom, a virtual tabletop's voice chat), pick a virtual audio cable here
        (VB-Cable or VoiceMeeter on Windows, BlackHole on macOS), then choose that cable as the microphone in the other app.
      </p>

      <h3 class="eyebrow inputs-head">Inputs</h3>
      <p class="note first">
        Mix another app's sound or a microphone into everything Echo plays, Discord included. To bring in an app (Syrinscape,
        Spotify, a game), set its sound output to a virtual audio cable and add the cable here.
      </p>
      @for (i of audio.inputs(); track i.deviceId) {
        @let state = audio.state(i);
        <div class="device" [class.off]="state !== 'ok'">
          <div class="top">
            <span class="name" [title]="i.label">
              {{ i.name ?? i.label }}
              @if (i.name) {
                <span class="sys">{{ i.label }}</span>
              }
            </span>
            <button class="icon-btn" type="button" title="Rename input" (click)="rename(i)"><span aria-hidden="true" class="icon">edit</span></button>
            @if (state === 'missing') {
              <span class="status">Not connected</span>
            } @else if (state && state !== 'ok') {
              <span class="status" [title]="state">Error</span>
            }
            <button class="icon-btn" type="button" title="Remove input" (click)="audio.remove(i.deviceId)"><span aria-hidden="true" class="icon">close</span></button>
          </div>
          <div class="controls">
            <button class="icon-btn" type="button" [class.active]="i.muted" [attr.aria-pressed]="i.muted" [title]="i.muted ? 'Unmute' : 'Mute'" (click)="audio.patch(i.deviceId, { muted: !i.muted })">
              <span aria-hidden="true" class="icon">{{ i.muted ? 'volume_off' : 'volume_up' }}</span>
            </button>
            <input class="slider vol" type="range" min="0" max="1" step="0.01" [attr.aria-label]="(i.name ?? i.label) + ' volume'" [value]="i.volume" [style.--p]="i.volume * 100 + '%'"
              #vol (input)="vol.style.setProperty('--p', +vol.value * 100 + '%'); audio.previewVolume(i.deviceId, +vol.value)" (change)="audio.patch(i.deviceId, { volume: +vol.value })" />
            <label class="toggle">
              <input type="checkbox" class="switch" [checked]="i.local" #loc (change)="audio.patch(i.deviceId, { local: loc.checked })" />
              Include in This Computer output
            </label>
          </div>
          @if (state && state !== 'ok' && state !== 'missing') {
            <p class="error">{{ state }}</p>
          }
        </div>
      }
      @if (loopRisk()) {
        <p class="warn"><span aria-hidden="true" class="icon">warning</span>If an input is the same cable This Computer output plays on, turn off its "Include in This Computer output", or the sound loops back on itself.</p>
      }
      <select class="input wide" aria-label="Add an input" #add (change)="addInput(add)" [disabled]="!addable().length">
        <option value="" selected disabled hidden>{{ addable().length ? 'Add an input…' : audio.devices().inputs.length ? 'Every input device is added' : 'No input devices found' }}</option>
        @for (d of addable(); track d.id) {
          <option [value]="d.id">{{ d.label }}</option>
        }
      </select>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      margin-bottom: 12px;
      font-size: 15px;
    }
    h3 {
      margin-bottom: 8px;
    }
    .inputs-head {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }
    .wide {
      width: 100%;
    }
    .note {
      margin: 8px 0 0;
      color: var(--text-faint);
      font-size: 12.5px;
      &.first {
        margin: 0 0 10px;
      }
    }
    .device {
      margin-bottom: 10px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg-1);
      &.off .name {
        color: var(--text-dim);
      }
    }
    .top,
    .controls {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-weight: 500;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* The device's own name after a custom one, with a divider between them. */
    .sys {
      margin-left: 8px;
      padding-left: 8px;
      border-left: 1px solid var(--border);
      color: var(--text-faint);
      font-size: 12px;
      font-weight: 400;
    }
    .status {
      color: var(--gold);
      font-size: 12px;
    }
    .vol {
      flex: 1;
      max-width: 220px;
    }
    .toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-left: auto;
      color: var(--text-dim);
      font-size: 13px;
      cursor: pointer;
    }
    .error,
    .warn {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin: 6px 0 0;
      font-size: 12.5px;
      user-select: text;
      .icon {
        font-size: 17px;
      }
    }
    .error {
      color: var(--red);
    }
    .warn {
      margin-bottom: 10px;
      color: var(--text-dim);
    }
  `,
})
export class AudioSettings {
  protected readonly audio = inject(AudioDevicesService);
  private readonly settings = inject(SettingsStore);
  private readonly dialogs = inject(DialogService);

  protected readonly saved = computed(() => this.settings.settings()?.localDevice ?? null);
  /** The saved This Computer device when it is connected. */
  protected readonly current = computed(() => {
    const s = this.saved();
    return s ? findDevice(this.audio.devices().outputs, s.id, s.label) : undefined;
  });
  /** Connected input devices not added yet. */
  protected readonly addable = computed(() => {
    const added = this.audio.inputs();
    return this.audio.devices().inputs.filter((d) => !added.some((i) => i.deviceId === d.id || i.label === d.label));
  });
  /** This Computer plays on a chosen device while an input also plays there: the same cable would loop. */
  protected readonly loopRisk = computed(() => !!this.saved() && this.audio.inputs().some((i) => i.local));

  protected pickOutput(id: string): void {
    this.audio.setLocalDevice(this.audio.devices().outputs.find((d) => d.id === id) ?? null);
  }

  /** Renaming back to the device's own name clears the custom one. */
  protected async rename(i: AudioInput): Promise<void> {
    const name = await this.dialogs.promptRename('input', i.name ?? i.label);
    if (name) this.audio.patch(i.deviceId, { name: name === i.label ? undefined : name });
  }

  protected addInput(select: HTMLSelectElement): void {
    const device = this.audio.devices().inputs.find((d) => d.id === select.value);
    select.value = '';
    if (device) this.audio.add(device);
  }
}
