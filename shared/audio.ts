// Audio devices for the mixer's inputs and the This Computer output (mixer -> main -> renderer).
// Types and pure helpers only (no electron, node or angular imports).

/** A device as the hidden mixer window sees it. Device ids are per origin: only the mixer's ids work there. */
export interface AudioDevice {
  id: string;
  label: string;
}

/** 'mixer:devices' event and 'mixer:get-devices' invoke. */
export interface AudioDevices {
  inputs: AudioDevice[];
  outputs: AudioDevice[];
  /** Per saved input (by its saved device id): 'ok', 'missing' (not connected) or an error message. */
  inputState: Record<string, string>;
}

/** The connected device for a saved one: the same id, else the same label (an id can change, e.g. after a driver update). */
export function findDevice(devices: readonly AudioDevice[], id: string, label: string): AudioDevice | undefined {
  return devices.find((d) => d.id === id) ?? devices.find((d) => d.label === label);
}

/**
 * Whether an input looks like a virtual audio cable (another app's sound) rather than a microphone. Decides the
 * default of "Include in This Computer output": a cable takes the app's sound away from the speakers, a microphone would echo.
 */
export function looksVirtual(label: string): boolean {
  return /cable|voicemeeter|blackhole|loopback|soundflower|virtual|vb-audio/i.test(label);
}
