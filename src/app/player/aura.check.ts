// Run: node src/app/player/aura.check.ts
import assert from 'node:assert/strict';
import { AuraMotion, MAX_SPEED, centerAt, gradientSwatches, paintAura, palette, smin, vividness, type Rgb, type Swatch } from './aura.ts';

/** Centers placed straight on their paths at time t. */
const on = (count: number, t: number) => Array.from({ length: count }, (_, i) => centerAt(i, t));

const n = 32;
const at = (buf: Uint8ClampedArray, [x, y]: [number, number]) => {
  const o = (Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n))) * 4;
  return [...buf.slice(o, o + 4)];
};
const red: Swatch = { rgb: [255, 0, 0], share: 0.5 };
const blue: Swatch = { rgb: [0, 0, 255], share: 0.5 };

// One color fills the square.
const one = new Uint8ClampedArray(n * n * 4);
paintAura(one, n, [red], on(1, 3));
assert.ok(one.every((v, i) => v === [255, 0, 0, 255][i % 4]));

// Two colors: each center sits in its own color (regions, not a blend), and pixels stay opaque.
const t = 5;
const two = new Uint8ClampedArray(n * n * 4);
paintAura(two, n, [red, blue], on(2, t));
const [r0, , b0, a0] = at(two, centerAt(0, t));
const [r1, , b1] = at(two, centerAt(1, t));
assert.ok(r0 > 200 && b0 < 55 && a0 === 255, 'red center is red');
assert.ok(b1 > 200 && r1 < 55, 'blue center is blue');

// A bigger share claims more of the square.
const count = (buf: Uint8ClampedArray) => {
  let reds = 0;
  for (let i = 0; i < buf.length; i += 4) if (buf[i] > buf[i + 2]) reds++;
  return reds;
};
const big = new Uint8ClampedArray(n * n * 4);
paintAura(
  big,
  n,
  [
    { ...red, share: 0.9 },
    { ...blue, share: 0.1 },
  ],
  on(2, t),
);
assert.ok(count(big) > count(two), 'red grows with its share');

// Vividness: greys and darks near 0, bright saturated colors near 1.
assert.equal(vividness([128, 128, 128]), 0);
assert.ok(vividness([20, 30, 60]) < 0.05);
assert.ok(vividness([250, 210, 60]) > 0.7);

// At the same small share, a vivid color claims more of the square than a dull one.
const area = (accent: Swatch) => {
  const buf = new Uint8ClampedArray(n * n * 4);
  paintAura(buf, n, [{ rgb: [0, 0, 0], share: 0.98 }, accent], on(2, t));
  let lit = 0;
  for (let i = 0; i < buf.length; i += 4) if (buf[i] + buf[i + 1] + buf[i + 2] > 3 * 60) lit++;
  return lit;
};
assert.ok(area({ rgb: [250, 210, 60], share: 0.02 }) > area({ rgb: [200, 200, 200], share: 0.02 }), 'vivid accent shows more');

// Corners are rounded by the smooth minimum: it is the plain minimum when the two distances are far apart (a straight
// border), and dips below it when they are close (near a corner, where two borders meet).
assert.equal(smin(0.1, 0.5, 0.15), 0.1);
assert.ok(smin(0.1, 0.1, 0.15) < 0.1 - 0.03);
assert.ok(smin(0.1, 0.2, 0.15) < 0.1 && smin(0.1, 0.2, 0.15) > smin(0.1, 0.1, 0.15));

// A tile without an image: its gradient's two ends and midpoint, then the icon; shares add up to the whole tile.
const tile = gradientSwatches([200, 100, 0], [0, 0, 0], [255, 255, 255]);
assert.deepEqual(
  tile.map((s) => s.rgb),
  [
    [150, 75, 0],
    [24, 12, 0],
    [87, 44, 0],
    [255, 255, 255],
  ],
);
assert.equal(Math.round(tile.reduce((sum, s) => sum + s.share, 0) * 1000), 1000);

// Paths stay inside the square.
for (let i = 0; i < 5; i++) for (let s = 0; s < 200; s += 0.7) for (const c of centerAt(i, s)) assert.ok(c > 0.1 && c < 0.9);

// Moving centers: over five minutes of uneven frames (and one long stall), none goes faster than MAX_SPEED or leaves
// the square, and once settled none comes close enough to another to pass through it.
{
  let seed = 3;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const motion = new AuraMotion(5, 0);
  let closest = Infinity;
  for (let s = 0; s < 300;) {
    const dt = s > 100 && s < 100.05 ? 3 : 0.005 + rand() * 0.04;
    s += dt;
    const before = motion.centers.map(([x, y]) => [x, y]);
    motion.step(s, dt);
    motion.centers.forEach(([x, y], i) => {
      assert.ok(Math.hypot(x - before[i][0], y - before[i][1]) <= MAX_SPEED * Math.min(dt, 0.25) + 1e-9, `too fast at ${s}`);
      assert.ok(x >= 0.05 && x <= 0.95 && y >= 0.05 && y <= 0.95);
    });
    if (s > 20)
      for (let i = 0; i < 5; i++)
        for (let j = i + 1; j < 5; j++)
          closest = Math.min(closest, Math.hypot(...([0, 1].map((k) => motion.centers[i][k] - motion.centers[j][k]) as [number, number])));
  }
  assert.ok(closest > 0.1, `centers kept apart: closest ${closest.toFixed(3)}`);
}

// Colors from pixels
const image = (...runs: [Rgb, number][]) => runs.flatMap(([c, n]) => Array.from({ length: n }, () => [...c, 255])).flat();

// Distinct colors come back exactly, most common first, with their shares.
assert.deepEqual(palette(image([[200, 30, 20], 50], [[30, 60, 200], 30], [[40, 160, 60], 15], [[240, 200, 30], 5]), 4), [
  { rgb: [200, 30, 20], share: 0.5 },
  { rgb: [30, 60, 200], share: 0.3 },
  { rgb: [40, 160, 60], share: 0.15 },
  { rgb: [240, 200, 30], share: 0.05 },
]);

// Near colors merge into their mean; asking for more colors than the image has gives fewer.
assert.deepEqual(palette(image([[100, 100, 100], 10], [[110, 110, 110], 10]), 1), [{ rgb: [105, 105, 105], share: 1 }]);
assert.deepEqual(palette(image([[10, 20, 30], 8]), 4), [{ rgb: [10, 20, 30], share: 1 }]);

// A small splash unlike the rest gets its own color, even with more shades than colors asked for (yellow lights in a
// blue night: 5 shades, 4 colors, the yellow 2%).
const night = palette(image([[10, 12, 20], 400], [[20, 30, 60], 300], [[30, 50, 100], 150], [[40, 70, 130], 130], [[250, 210, 60], 20]), 4);
assert.equal(night.length, 4);
assert.deepEqual(
  night.find((s) => s.rgb[0] > 200),
  { rgb: [250, 210, 60], share: 0.02 },
);

// A highlight's group comes out as the highlight, not its blend with the pixels around it: yellow lights plus their
// yellow-into-blue edge pixels average to about R 195; the vivid yellow pulls it past 215.
const lit = palette(image([[30, 60, 120], 900], [[250, 210, 60], 20], [[162, 150, 84], 30]), 2);
assert.ok(lit[1].rgb[0] > 215, `highlight stays bright: ${lit[1].rgb}`);
assert.equal(lit[1].share, 50 / 950); // shares still count real pixels

// Specks under half a percent are dropped.
assert.deepEqual(palette(image([[0, 0, 255], 999], [[255, 0, 0], 1]), 2), [{ rgb: [0, 0, 255], share: 0.999 }]);

// Transparent pixels don't count; nothing opaque, no colors.
assert.deepEqual(palette([0, 0, 0, 0, 9, 9, 9, 255], 2), [{ rgb: [9, 9, 9], share: 1 }]);
assert.deepEqual(palette([1, 2, 3, 0], 2), []);

console.log('# aura ok');
