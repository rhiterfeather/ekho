import { moveItemInArray } from '@angular/cdk/drag-drop';
import { Directive, ElementRef, Injectable, computed, inject, input } from '@angular/core';
import { looksVirtual, type AudioDevice, type AudioDevices } from '../../../shared/audio';
import type { AudioInput } from '../../../shared/settings';
import { echo, mainState } from '../core/echo';
import { SettingsStore } from '../core/settings-store';

/** The connected audio devices (as the mixer reports them) and the input devices mixed in (saved in the settings). */
@Injectable({ providedIn: 'root' })
export class AudioDevicesService {
  private readonly settings = inject(SettingsStore);
  readonly devices = mainState<AudioDevices>('mixer:devices', 'mixer:get-devices', { inputs: [], outputs: [], inputState: {} });
  readonly inputs = computed(() => this.settings.settings()?.inputs ?? []);

  /** 'ok', 'missing', an error message, or undefined before the mixer has tried it. */
  state(input: AudioInput): string | undefined {
    return this.devices().inputState[input.deviceId];
  }

  add(device: AudioDevice): void {
    const input: AudioInput = { deviceId: device.id, label: device.label, volume: 1, muted: false, local: looksVirtual(device.label) };
    void this.settings.set({ inputs: [...this.inputs(), input] });
  }

  patch(deviceId: string, patch: Partial<AudioInput>): void {
    void this.settings.set({ inputs: this.inputs().map((i) => (i.deviceId === deviceId ? { ...i, ...patch } : i)) });
  }

  /** Moves an input to another one's place (sidebar drag); the Settings list follows the same order. */
  move(from: string, to: string): void {
    const inputs = [...this.inputs()];
    const i = inputs.findIndex((x) => x.deviceId === from);
    const j = inputs.findIndex((x) => x.deviceId === to);
    if (i < 0 || j < 0) return;
    moveItemInArray(inputs, i, j);
    void this.settings.set({ inputs });
  }

  remove(deviceId: string): void {
    void this.settings.set({ inputs: this.inputs().filter((i) => i.deviceId !== deviceId) });
  }

  setLocalDevice(device: AudioDevice | null): void {
    void this.settings.set({ localDevice: device });
  }
}

/**
 * An audio input's volume slider, on an `<input class="slider">` (the sidebar and Settings both show one): while it
 * is dragged only the mixer follows; releasing it saves the volume.
 */
@Directive({
  selector: 'input[echoInputVolume]',
  host: {
    type: 'range',
    min: '0',
    max: '1',
    step: '0.01',
    '[attr.aria-label]': '(input().name ?? input().label) + " volume"',
    '[value]': 'input().volume',
    '[style.--p]': 'input().volume * 100 + "%"',
    '(input)': 'slide()',
    '(change)': 'audio.patch(input().deviceId, { volume: +el.value })',
  },
})
export class InputVolume {
  readonly input = input.required<AudioInput>({ alias: 'echoInputVolume' });
  protected readonly audio = inject(AudioDevicesService);
  protected readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  protected slide(): void {
    this.el.style.setProperty('--p', +this.el.value * 100 + '%');
    echo.send('mixer:input-volume', this.input().deviceId, +this.el.value);
  }
}
