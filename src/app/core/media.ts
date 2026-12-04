import type { Collection } from '../../../shared/data';
export { trackName } from '../../../shared/data';

/** ekho-media://library/<path> URL for a library-relative path (served by electron/media-protocol.ts, supports Range). */
export function mediaUrl(path: string): string {
  return 'ekho-media://library/' + path.split('/').map(encodeURIComponent).join('/');
}

/**
 * The file an element plays was moved or renamed: its old URL 404s on the next Range request (seek, loop,
 * re-buffer), so point it at the new path and carry on from the same position.
 */
export function repoint(a: HTMLAudioElement, path: string): void {
  const t = a.currentTime;
  const paused = a.paused;
  a.src = mediaUrl(path);
  a.currentTime = t;
  if (!paused) void a.play().catch(() => {});
}

/** URL of a tile image (Collection.art, a fixed-shape file name in <library>/.ekho/art). */
export const artUrl = (art: string): string => 'ekho-media://art/' + art;

/** Gruvbox palette for category chips (any CSS color is allowed, these are the defaults to offer). */
export const CHIP_COLORS: readonly string[] = [
  '#fabd2f', // yellow
  '#83a598', // blue
  '#fb4934', // red
  '#d3869b', // purple
  '#8ec07c', // aqua
  '#fe9514', // amber
  '#458588', // dark blue
  '#b3470e', // rust (gruvbox's faded orange #af3a03, slightly lightened)
  '#b8bb26', // green
  '#a8528a', // plum (gruvbox's faded purple #8f3f71, lightened to read on dark)
];

/** Gradient color per collection tile, null for tiles with art: the palette in order as if tiles with art weren't there. */
export function tileColors(items: readonly Collection[]): (string | null)[] {
  let n = 0;
  return items.map((c) => (c.art ? null : CHIP_COLORS[n++ % CHIP_COLORS.length]));
}
