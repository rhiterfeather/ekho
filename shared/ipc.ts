// The IPC contract between the main process and the main window's renderer (electron/preload.ts bridges it):
// every channel with its arguments and result. electron/ipc.ts and src/app/core/ekho.ts type their calls with it, so
// a renamed channel or a changed payload fails the typecheck on both sides.
// Not here: the hidden mixer window's and the browser tabs' own channels (electron/audio, electron/tab-preload.ts).
// Types only (no electron, node or angular imports).
import type { AudioDevices } from './audio.ts';
import type { EkhoData, LibraryScan, PathMove } from './data.ts';
import type { DiscordState } from './discord.ts';
import type { AppSettings, NotifyPayload } from './settings.ts';
import type { Bounds, TabMedia, TabOpenRequest, TabUpdate } from './tabs.ts';

/** Renderer -> main, answered: `ekho.invoke` / `handle`. A rejected handler rejects the invoke. */
export interface Invokes {
  'app:pick-folder': () => string | null;
  /** False when the save dialog was cancelled. */
  'app:download-bot-icon': () => boolean;
  /** The version of a downloaded update waiting to install, else null. */
  'app:update': () => string | null;
  /** Quits, installs the downloaded update and starts Ekho again. */
  'app:install-update': () => void;
  'settings:get': () => AppSettings;
  /** Main keeps only known keys with valid values; returns the settings now in effect. */
  'settings:set': (patch: Partial<AppSettings>) => AppSettings;
  'store:load': () => { root: string; data: EkhoData | null };
  /** False when the write failed (main has shown why): the renderer keeps the data unsaved and tries again. */
  'store:save': (root: string, data: EkhoData) => boolean;
  /** Saves a tile image (WebP) into `root`'s art folder; returns its Collection.art name. */
  'store:art': (root: string, bytes: Uint8Array) => string;
  /** Null while no library folder is open. */
  'library:scan': () => LibraryScan | null;
  'library:mkdir': (relDir: string) => string;
  'library:move': (paths: string[], destDir: string) => PathMove[];
  /** The new path, and the audio files whose paths changed. */
  'library:rename': (path: string, newName: string) => { path: string; moves: PathMove[] };
  'library:trash': (paths: string[]) => void;
  'library:open': (path: string) => void;
  'library:reveal': (path: string) => void;
  'tabs:create': (url: string, bounds: Bounds) => TabUpdate;
  'tabs:clear-data': () => void;
  'mixer:get-devices': () => AudioDevices;
  'discord:state': () => DiscordState;
  /** '' removes the token. */
  'discord:set-token': (token: string) => void;
  'discord:connect': () => void;
  'discord:disconnect': () => void;
  /** 'local' or a voice channel id. */
  'discord:select-output': (id: string) => void;
}

/** Renderer -> main, one-way: `ekho.send` / `listen`. */
export interface Sends {
  'tabs:close': (id: number) => void;
  'tabs:show': (id: number, bounds: Bounds) => void;
  'tabs:hide-all': () => void;
  'tabs:navigate': (id: number, url: string) => void;
  'tabs:back': (id: number) => void;
  'tabs:forward': (id: number) => void;
  'tabs:reload': (id: number) => void;
  'tabs:stop': (id: number) => void;
  /** A browser tab's mute button. */
  'mixer:set-muted': (tabId: number, muted: boolean) => void;
  /** An input's volume while its slider is dragged (saved through the settings on release). */
  'mixer:input-volume': (deviceId: string, volume: number) => void;
}

/** Main -> renderer: `emit` / `ekho.on`. */
export interface Events {
  'app:notify': NotifyPayload;
  /** An update finished downloading: its version. */
  'app:update-ready': string;
  /**
   * The main window went off screen (minimized, hidden: false) or came back (true). The page can't tell by itself:
   * with backgroundThrottling off, document.visibilityState stays 'visible' and animation frames keep running.
   */
  'app:window-shown': boolean;
  'library:changed': LibraryScan;
  'tabs:updated': TabUpdate;
  'tabs:media': TabMedia;
  'tabs:open-request': TabOpenRequest;
  'mixer:devices': AudioDevices;
  'discord:state': DiscordState;
}
