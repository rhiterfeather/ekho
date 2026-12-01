// Machine settings (main <-> renderer). Stored in <userData>/settings.json.
export interface Bookmark {
  id: string;
  name: string;
  url: string;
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
};

/** Payload of the `app:notify` event (main -> renderer toast). */
export interface NotifyPayload {
  kind: 'info' | 'error';
  message: string;
}
