export { trackName } from '../../../shared/data';

/** echo-media://library/<path> URL for a library-relative path (served by electron/media-protocol.ts, supports Range). */
export function mediaUrl(path: string): string {
  return 'echo-media://library/' + path.split('/').map(encodeURIComponent).join('/');
}

/** Gruvbox palette for category chips (any CSS color is allowed, these are the defaults to offer). */
export const CHIP_COLORS: readonly string[] = [
  '#fabd2f', // yellow
  '#d3869b', // purple
  '#b8bb26', // green
  '#fe9514', // amber
  '#fb4934', // red
  '#83a598', // blue
  '#8ec07c', // aqua
  '#b3470e', // rust (gruvbox's faded orange #af3a03, slightly lightened)
  '#458588', // dark blue
  '#a8528a', // plum (gruvbox's faded purple #8f3f71, lightened to read on dark)
];

/** Art color for the i-th collection tile (crates, playlists, soundboards). */
export const chipColor = (i: number): string => CHIP_COLORS[i % CHIP_COLORS.length];
