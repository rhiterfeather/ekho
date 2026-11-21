// Browser tab payloads (main <-> renderer). A tab's id is its webContents id.
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `tabs:updated` event payload; also the result of `tabs:create`. */
export interface TabUpdate {
  id: number;
  url: string;
  title: string;
  favicon: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
}

/** `tabs:media` event payload. */
export interface TabMedia {
  id: number;
  playing: boolean;
}

/** `tabs:open-request` event payload: a page asked for a new window. */
export interface TabOpenRequest {
  url: string;
}
