import assert from 'node:assert/strict';
import { clampView, cropRect, initialView, MAX_ZOOM, panBy, zoomAt } from './crop.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// wide image: zoom 1 = full height, centered
const wide = { w: 2000, h: 1000 };
assert.deepEqual(cropRect(wide, initialView(wide)), { x: 200, y: 0, w: 1600, h: 1000 });
// tall image: zoom 1 = full width
const tall = { w: 1000, h: 3000 };
assert.deepEqual(cropRect(tall, initialView(tall)), { x: 0, y: 1187.5, w: 1000, h: 625 });

// panning stops at the image's edges
assert.deepEqual(cropRect(wide, panBy(wide, initialView(wide), 5000, 5000)), { x: 0, y: 0, w: 1600, h: 1000 });
assert.deepEqual(cropRect(wide, panBy(wide, initialView(wide), -5000, 0)), { x: 400, y: 0, w: 1600, h: 1000 });

// zoom is clamped to [1, MAX_ZOOM]
assert.equal(clampView(wide, { cx: 1000, cy: 500, zoom: 0.2 }).zoom, 1);
assert.equal(clampView(wide, { cx: 1000, cy: 500, zoom: 99 }).zoom, MAX_ZOOM);

// zoomAt keeps the point under the cursor fixed (when no edge interferes)
const v = { cx: 1000, cy: 500, zoom: 2 }; // crop 800x500 at (600, 250)
const before = cropRect(wide, v);
const after = cropRect(wide, zoomAt(wide, v, 4, 0.25, 0.75));
near(before.x + 0.25 * before.w, after.x + 0.25 * after.w);
near(before.y + 0.75 * before.h, after.y + 0.75 * after.h);
// zooming back out near an edge re-clamps into the image
const out = cropRect(wide, zoomAt(wide, { cx: 1950, cy: 500, zoom: 8 }, 1, 0.5, 0.5));
assert.ok(out.x >= 0 && out.x + out.w <= wide.w && out.y >= 0 && out.y + out.h <= wide.h);

console.log('crop ok');
