import { moveItemInArray } from '@angular/cdk/drag-drop';
import { Injectable, computed, inject, signal } from '@angular/core';
import { looksVirtual, type AudioDevice, type AudioDevices } from '../../../shared/audio';
import type { AudioInput } from '../../../shared/settings';
import { echo } from '../core/echo';
import { SettingsStore } from '../core/settings-store';

/** The connected audio devices (as the mixer reports them) and the input devices mixed in (saved in the settings). */
@Injectable({ providedIn: 'root' })
export class AudioDevicesService {
  private readonly settings = inject(SettingsStore);
  readonly devices = signal<AudioDevices>({ inputs: [], outputs: [], inputState: {} });
  readonly inputs = computed(() => this.settings.settings()?.inputs ?? []);

  constructor() {
    let pushed = false;
    echo.on<AudioDevices>('mixer:devices', (d) => {
      pushed = true;
      this.devices.set(d);
    });
    echo.invoke<AudioDevices>('mixer:get-devices').then(
      (d) => {
        if (!pushed) this.devices.set(d); // a pushed list is newer
      },
      () => undefined,
    );
  }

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

  /** While a volume slider is dragged; `patch` saves it on release. */
  previewVolume(deviceId: string, volume: number): void {
    echo.send('mixer:input-volume', deviceId, volume);
  }

  setLocalDevice(device: AudioDevice | null): void {
    void this.settings.set({ localDevice: device });
  }
}
