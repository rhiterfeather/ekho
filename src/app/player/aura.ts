export type Rgb = [number, number, number];
/** A main color of an image and the share of its pixels (0-1) that are nearest to it. */
export interface Swatch {
  rgb: Rgb;
  share: number;
}

const dist = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const lum = (p: Rgb) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
/** Groups smaller than this share of the image are dropped: specks, not colors. */
const MIN_SHARE = 0.005;

/** 0 (grey, black, dark) to 1 (bright, saturated): chroma times brightness. */
export function vividness([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  return ((max - Math.min(r, g, b)) / 255) * (max / 255);
}

/**
 * An image's main colors, most common first: k-means over its pixels (RGBA, as getImageData gives them; transparent
 * ones skipped). Seeded farthest-first from the median-brightness pixel, so a small splash of a color unlike the rest
 * (yellow lights in a blue night) gets a group of its own instead of being averaged into its neighbor; deterministic,
 * so an image always gives the same colors. Vivid pixels weigh more in a group's color (not its share), so the group
 * around a highlight comes out as the highlight, not its blend with the pixels next to it. Fewer than k when the image
 * has fewer distinct colors.
 */
export function palette(px: ArrayLike<number>, k: number): Swatch[] {
  const pts: Rgb[] = [];
  for (let i = 0; i + 3 < px.length; i += 4) if (px[i + 3] > 127) pts.push([px[i], px[i + 1], px[i + 2]]);
  if (!pts.length) return [];
  const sorted = [...pts].sort((a, b) => lum(a) - lum(b));
  let centers: Rgb[] = [sorted[sorted.length >> 1]];
  while (centers.length < k) {
    let far = pts[0];
    let farD = -1;
    for (const p of pts) {
      const d = Math.min(...centers.map((c) => dist(p, c)));
      if (d > farD) [far, farD] = [p, d];
    }
    if (farD === 0) break; // every pixel already matches a seed
    centers.push(far);
  }
  // A pixel's weight in its group's color: about 1 for dull and half-blended pixels, up to ~13 for a pure highlight.
  const pull = pts.map((p) => 1 + 30 * vividness(p) ** 3);
  let counts: number[] = [];
  for (let round = 0; round < 10; round++) {
    const sums = centers.map((): Rgb => [0, 0, 0]);
    const pulls = centers.map(() => 0);
    counts = centers.map(() => 0);
    pts.forEach((p, i) => {
      let best = 0;
      for (let j = 1; j < centers.length; j++) if (dist(p, centers[j]) < dist(p, centers[best])) best = j;
      for (let c = 0; c < 3; c++) sums[best][c] += p[c] * pull[i];
      pulls[best] += pull[i];
      counts[best]++;
    });
    centers = centers.map((c, j) => (counts[j] ? (sums[j].map((s) => s / pulls[j]) as Rgb) : c));
  }
  return centers
    .map((c, j) => ({ rgb: c.map(Math.round) as Rgb, share: counts[j] / pts.length }))
    .filter((s) => s.share >= MIN_SHARE)
    .sort((a, b) => b.share - a.share);
}

/**
 * The colors of a tile without an image (styles.scss .tile > .art): its gradient, `color` mixed into `ground` at 75%
 * (one end) and 12% (the other end), with the midpoint between them, plus a little of the icon's color on top.
 */
export function gradientSwatches(color: Rgb, ground: Rgb, icon: Rgb): Swatch[] {
  const mix = (p: number): Rgb => [0, 1, 2].map((k) => Math.round(color[k] * p + ground[k] * (1 - p))) as Rgb;
  return [
    { rgb: mix(0.75), share: 0.32 },
    { rgb: mix(0.12), share: 0.32 },
    { rgb: mix(0.435), share: 0.28 },
    { rgb: icon, share: 0.08 },
  ];
}

/**
 * How much of the square a swatch claims: its share of the image, plus a bonus for vivid colors, so a small splash that
 * stands out (yellow lights in a blue night) shows as more than a sliver. Dull colors get almost no bonus.
 */
export const weight = (s: Swatch) => s.share + 0.25 * vividness(s.rgb) ** 2;

/** Where swatch i's center is headed at time t (seconds), in 0-1 square coordinates: a slow Lissajous path of its own. */
export function centerAt(i: number, t: number): [number, number] {
  return [0.5 + 0.34 * Math.sin(t * (0.23 + 0.07 * i) + i * 2.1), 0.5 + 0.34 * Math.cos(t * (0.19 + 0.05 * i) + i * 1.3)];
}

/** Top speed of a center, in square widths per second. */
export const MAX_SPEED = 0.06;
/** Centers closer than this push each other apart. */
const SPACE = 0.25;

/**
 * The centers as things that move: each is pulled along its path (centerAt) but can't go faster than MAX_SPEED, and
 * centers inside each other's SPACE push apart. Placed straight on their paths, two centers passing close swing the
 * border between them across the square in an instant (it sits between them, and pivots on them); this way they slow
 * down, lag their paths a little, and slide around each other instead of through.
 */
export class AuraMotion {
  readonly centers: [number, number][];
  private readonly velocity: [number, number][];

  constructor(count: number, t: number) {
    this.centers = Array.from({ length: count }, (_, i) => centerAt(i, t));
    this.velocity = this.centers.map(() => [0, 0]);
  }

  /** Moves the centers on to time t, `dt` seconds after the last step. */
  step(t: number, dt: number): void {
    // ponytail: fixed 1/60 s substeps, capped at a quarter second (a backgrounded window resumes from where it was).
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 1 / 60) this.tick(t, Math.min(left, 1 / 60));
  }

  private tick(t: number, dt: number): void {
    const { centers, velocity } = this;
    centers.forEach(([x, y], i) => {
      const [tx, ty] = centerAt(i, t);
      let ax = 1.5 * (tx - x);
      let ay = 1.5 * (ty - y);
      centers.forEach(([ox, oy], j) => {
        const d = Math.hypot(x - ox, y - oy);
        if (j === i || d >= SPACE) return;
        // Straight apart; two on the same spot part along a fixed angle of their own.
        const [ux, uy] = d > 1e-6 ? [(x - ox) / d, (y - oy) / d] : [Math.cos(i), Math.sin(i)];
        const push = 3 * (1 - d / SPACE);
        ax += push * ux;
        ay += push * uy;
      });
      const v = velocity[i];
      v[0] = (v[0] + ax * dt) * (1 - 2 * dt); // damped, so they glide instead of bouncing
      v[1] = (v[1] + ay * dt) * (1 - 2 * dt);
      const speed = Math.hypot(v[0], v[1]);
      if (speed > MAX_SPEED) [v[0], v[1]] = [(v[0] / speed) * MAX_SPEED, (v[1] / speed) * MAX_SPEED];
    });
    centers.forEach((c, i) => {
      c[0] = Math.min(0.95, Math.max(0.05, c[0] + velocity[i][0] * dt));
      c[1] = Math.min(0.95, Math.max(0.05, c[1] + velocity[i][1] * dt));
    });
  }
}

/** Smooth minimum: min(a, b), except within `k` of each other, where it dips below both. That dip rounds corners. */
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};

const smoothstep = (lo: number, hi: number, v: number) => {
  const x = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return x * x * (3 - 2 * x);
};

/**
 * Paints the aura into an n x n RGBA buffer: a soft power diagram with rounded corners. Each pixel belongs to the
 * nearest center, where a bigger weight pushes its border out (so common and vivid colors cover more); regions touch
 * and never overlap, and as the centers move they press against and slide past each other.
 * Across a border, two colors fade straight into each other: a pixel mixes its own color with only the regions whose
 * border it is near, each by how near (never the far colors, which would muddy the border into an outline). Where
 * borders meet (and where one meets a side of the square), the region's corner is rounded off: its own color follows
 * a smooth minimum of the distances to its borders instead of the plain minimum, which would come to a point.
 * `round`: corner radius, and `fade`: how far a region's color eases into the mix at its edge, both in square widths.
 */
export function paintAura(
  out: Uint8ClampedArray,
  n: number,
  swatches: readonly Swatch[],
  centers: readonly (readonly [number, number])[],
  round = 0.15,
  fade = 0.06,
): void {
  const weights = swatches.map(weight);
  const scores = new Array<number>(swatches.length);
  for (let py = 0; py < n; py++) {
    for (let px = 0; px < n; px++) {
      const x = (px + 0.5) / n;
      const y = (py + 0.5) / n;
      let best = 0;
      for (let i = 0; i < swatches.length; i++) {
        const [cx, cy] = centers[i];
        scores[i] = 0.3 * weights[i] - (x - cx) ** 2 - (y - cy) ** 2;
        if (scores[i] > scores[best]) best = i;
      }
      // The distance to the border with each other region is where their scores tie (score gap / the gap's gradient).
      // Edge: the smooth minimum of those (and the sides of the square), which rounds the region's corners.
      // Mix: this region plus the ones whose border is near, each by how near; far ones get nothing (no mud).
      let edge = smin(smin(x, 1 - x, round), smin(y, 1 - y, round), round);
      const [bx, by] = centers[best];
      let [r, g, b] = swatches[best].rgb;
      let total = 1;
      for (let i = 0; i < swatches.length; i++) {
        const apart = 2 * Math.hypot(centers[i][0] - bx, centers[i][1] - by);
        if (i === best || apart === 0) continue;
        const d = (scores[best] - scores[i]) / apart;
        edge = smin(edge, d, round);
        const w = Math.exp(-d / fade);
        r += w * swatches[i].rgb[0];
        g += w * swatches[i].rgb[1];
        b += w * swatches[i].rgb[2];
        total += w;
      }
      // Its own color inside the rounded edge, easing into the mix toward it.
      const own = smoothstep(0, fade, edge);
      const [cr, cg, cb] = swatches[best].rgb;
      const o = (py * n + px) * 4;
      out[o] = own * cr + ((1 - own) * r) / total;
      out[o + 1] = own * cg + ((1 - own) * g) / total;
      out[o + 2] = own * cb + ((1 - own) * b) / total;
      out[o + 3] = 255;
    }
  }
}
