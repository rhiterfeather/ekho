export { trackName } from '../../../shared/data';

/** echo-media://library/<path> URL for a library-relative path (served by electron/media-protocol.ts, supports Range). */
export function mediaUrl(path: string): string {
  return 'echo-media://library/' + path.split('/').map(encodeURIComponent).join('/');
}

/** Neon palette for category chips (any CSS color is allowed, these are the defaults to offer). */
export const CHIP_COLORS: readonly string[] = [
  '#22e4ff', // cyan
  '#ff3db4', // magenta
  '#a6ff3d', // lime
  '#ffb02e', // amber
  '#ff4d6d', // red
  '#9d7bff', // violet
  '#3dffa8', // mint
  '#ff7a3d', // orange
  '#3d8bff', // blue
  '#c04dff', // purple (kept apart from magenta and violet)
];
