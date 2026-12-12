// Machine settings (main <-> renderer). Stored in <userData>/settings.json.
import type { AudioDevice } from './audio.ts';

export interface Bookmark {
  id: string;
  name: string;
  url: string;
}

/** An audio input device mixed into everything Ekho plays (e.g. a virtual audio cable carrying another app). */
export interface AudioInput {
  /** The mixer's id for the device; the label finds it again if the id changes. */
  deviceId: string;
  /** The device's own name (also used to find it again). */
  label: string;
  /** The user's name for it; unset = the device's name. */
  name?: string;
  /** 0..1 */
  volume: number;
  muted: boolean;
  /** "Include in This Computer output": on for an app routed through a cable (or you don't hear it), off for a microphone. */
  local: boolean;
}

export interface AppSettings {
  /** Sidebar bookmarks. */
  bookmarks: Bookmark[];
  libraryPath: string | null;
  /** Browser tabs ad blocking. */
  adblock: boolean;
  /** URLs of open browser tabs, restored on launch. */
  tabs: string[];
  /** Sidebar nav order (route paths). */
  navOrder: string[];
  /** Sidebar order of the bot's Discord servers (guild ids). */
  guildOrder: string[];
  /** Allow several outputs at once. */
  multipleOutputs: boolean;
  /** Selected outputs: 'local' or Discord voice channel ids. */
  outputs: string[];
  /** Audio input devices mixed in. */
  inputs: AudioInput[];
  /** The device This Computer output plays on (e.g. a virtual cable, so other apps can use Ekho as a microphone); null = system default. */
  localDevice: AudioDevice | null;
  /** 0..1, playlists and crates (the music deck). */
  musicVolume: number;
  /** 0..1, soundboard sounds (times each sound's own volume). */
  soundsVolume: number;
  /** Check GitHub for a new version at launch, download it and install it on quit. Off: Ekho never contacts GitHub. */
  autoUpdate: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  libraryPath: null,
  adblock: true,
  tabs: [],
  bookmarks: [],
  navOrder: [],
  guildOrder: [],
  multipleOutputs: false,
  outputs: ['local'],
  inputs: [],
  localDevice: null,
  musicVolume: 1,
  soundsVolume: 1,
  autoUpdate: true,
};

/** Payload of the `app:notify` event (main -> renderer toast). */
export interface NotifyPayload {
  kind: 'info' | 'warn' | 'error';
  message: string;
}
