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

/** How many --tile-* colors themes.scss has. */
const TILE_COLORS = 10;

/** A CSS color (var() included) as RGB, as the page paints it. */
export function cssRgb(color: string): [number, number, number] {
  const probe = document.createElement('i');
  probe.style.color = color;
  document.body.append(probe);
  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

/** The tile colors (themes.scss --tile-*) as hex: the colors offered for category chips, which store the hex. */
export function themeTileColors(): string[] {
  return Array.from(
    { length: TILE_COLORS },
    (_, i) =>
      '#' +
      cssRgb(`var(--tile-${i + 1})`)
        .map((v) => v.toString(16).padStart(2, '0'))
        .join(''),
  );
}

/**
 * Gradient color per collection tile, null for tiles with art: the tile colors (`var(--tile-<n>)`) in order as if tiles
 * with art weren't there.
 */
export function tileColors(items: readonly Collection[]): (string | null)[] {
  let n = 0;
  return items.map((c) => (c.art ? null : `var(--tile-${(n++ % TILE_COLORS) + 1})`));
}
