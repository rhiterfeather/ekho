// Pure framing math for the tile image editor (crop-dialog.ts). Everything is in image pixels.

/** Tile art shape (styles.scss `.tile > .art`). */
export const ASPECT = 16 / 10;
export const MAX_ZOOM = 8;

export interface Size {
  w: number;
  h: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** The image point shown at the frame's center, and the zoom (1 = the largest tile-shaped area that fits the image). */
export interface View {
  cx: number;
  cy: number;
  zoom: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function cropSize(img: Size, zoom: number): Size {
  const w = Math.min(img.w, img.h * ASPECT) / zoom;
  return { w, h: w / ASPECT };
}

/** Centered, zoomed out as far as the frame allows: what tiles showed before the editor existed. */
export const initialView = (img: Size): View => ({ cx: img.w / 2, cy: img.h / 2, zoom: 1 });

/** Keeps the zoom in range and the frame inside the image, so the tile never shows past the image's edges. */
export function clampView(img: Size, v: View): View {
  const zoom = clamp(v.zoom, 1, MAX_ZOOM);
  const s = cropSize(img, zoom);
  return { zoom, cx: clamp(v.cx, s.w / 2, img.w - s.w / 2), cy: clamp(v.cy, s.h / 2, img.h - s.h / 2) };
}

/** The part of the image the tile shows. */
export function cropRect(img: Size, v: View): Rect {
  const s = cropSize(img, v.zoom);
  return { x: v.cx - s.w / 2, y: v.cy - s.h / 2, ...s };
}

/** Zooms keeping the image point at (fx, fy) in place: fractions of the frame, 0.5/0.5 = its center. */
export function zoomAt(img: Size, v: View, zoom: number, fx: number, fy: number): View {
  const r = cropRect(img, v);
  const z = clamp(zoom, 1, MAX_ZOOM);
  const s = cropSize(img, z);
  return clampView(img, { zoom: z, cx: r.x + fx * r.w + (0.5 - fx) * s.w, cy: r.y + fy * r.h + (0.5 - fy) * s.h });
}

/** Moves the image by (dx, dy) image pixels (the frame moves the opposite way). */
export const panBy = (img: Size, v: View, dx: number, dy: number): View => clampView(img, { ...v, cx: v.cx - dx, cy: v.cy - dy });
