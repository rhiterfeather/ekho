// Run: node src/app/player/aura.check.ts
import assert from 'node:assert/strict';
import { auraLayers, gradientSwatches, palette, vividness, type Rgb, type Swatch } from './aura.ts';

// Vividness: greys and darks near 0, bright saturated colors near 1.
assert.equal(vividness([128, 128, 128]), 0);
assert.ok(vividness([20, 30, 60]) < 0.05);
assert.ok(vividness([250, 210, 60]) > 0.7);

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

// Layers for the shader: colors as 0-1 RGB; a layer as weighty as the ground starts low (covers much of the square), a
// rare one starts high (glints on the noise's peaks), a vivid one lower than a dull one of the same share.
{
  const ground: Swatch = { rgb: [20, 30, 60], share: 0.6 };
  const layers = auraLayers([
    ground,
    { rgb: [40, 60, 120], share: 0.6 },
    { rgb: [128, 128, 128], share: 0.02 },
    { rgb: [250, 210, 60], share: 0.02 },
  ]);
  assert.equal(layers.count, 4);
  assert.deepEqual(
    [...layers.colors.slice(0, 3)].map((v) => Math.round(v * 255)),
    [20, 30, 60],
  );
  assert.ok(Math.abs(layers.floors[1] - 0.1) < 0.02, `as weighty as the ground: ${layers.floors[1]}`);
  assert.ok(layers.floors[2] > 0.5, `rare: ${layers.floors[2]}`);
  assert.ok(layers.floors[3] < layers.floors[2], 'vivid beats dull');
  // At most five layers; none for no colors.
  assert.equal(auraLayers(Array.from({ length: 7 }, () => ground)).count, 5);
  assert.equal(auraLayers([]).count, 0);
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
