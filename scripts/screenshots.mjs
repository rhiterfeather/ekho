// README screenshots: turns raw captures of the Ekho window on a solid magenta (#FF00FF) desktop into the images in
// docs/screenshots/: transparent background, Windows' window shadow (scripts/screenshot-shadow.png), the same neutral
// border and rounded corners on every shot, Discord server icons blurred.
//
// Capture: Ekho at its default size (1280x800, not maximized), 100% display scaling, magenta desktop. Win+Shift+S,
// rectangle around the whole window with magenta on every side, save as PNG to docs/screenshots/raw/<name>.png.
//
//   npx electron scripts/screenshots.mjs [name ...]        process raw/<name>.png (default: every raw PNG)
//   npx electron scripts/screenshots.mjs --shadow <file>   rebuild screenshot-shadow.png from a raw capture whose
//                                                          shadow is fully in frame (after a window size change)
import { app, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const rawDir = path.join(root, 'docs', 'screenshots', 'raw');
const outDir = path.join(root, 'docs', 'screenshots');
const shadowFile = path.join(root, 'scripts', 'screenshot-shadow.png');

const WIN_W = 1282; // window incl. its 1px border
const WIN_H = 801;
const M = { l: 32, t: 10, r: 31, b: 63 }; // room for the shadow around the window
const W = WIN_W + M.l + M.r;
const H = WIN_H + M.t + M.b;
const RADIUS = 8; // Windows 11 window corners
const CORNER = 10; // corner squares hold only the window frame's flat color (around the panels)
const BORDER = { gray: 94, alpha: 0.5 }; // Windows' unfocused window border, measured on magenta

const isBg = (r, g, b) => g <= 8 && Math.abs(r - b) <= 8; // magenta, or magenta darkened by the shadow
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const diff = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);

function decode(file) {
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) throw new Error(`cannot read ${file}`);
  const { width: w, height: h } = img.getSize();
  const bgra = img.toBitmap();
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bgra[i + 2];
    data[i + 1] = bgra[i + 1];
    data[i + 2] = bgra[i];
    data[i + 3] = bgra[i + 3];
  }
  return { w, h, data };
}

function encode(file, { w, h, data }) {
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(typed) >>> 0);
    return Buffer.concat([len, typed, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA, straight alpha
  const rows = Buffer.alloc((w * 4 + 1) * h); // filter byte 0 per row
  for (let y = 0; y < h; y++) data.copy(rows, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const idat = zlib.deflateSync(rows, { level: 9 });
  fs.writeFileSync(file, Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]));
}

/** The window in a raw capture (everything that isn't magenta or shadow): its top-left and a window-relative reader. */
function findWindow(img, file) {
  const { w, h, data } = img;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (isBg(data[i], data[i + 1], data[i + 2])) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  const size = `${x1 - x0 + 1}x${y1 - y0 + 1}`;
  if (size !== `${WIN_W}x${WIN_H}`)
    throw new Error(
      `${file}: found a ${size} window, expected ${WIN_W}x${WIN_H} (default window size, 100% scaling, nothing else on the magenta)`,
    );
  const at = (x, y) => [...data.subarray(((y0 + y) * w + x0 + x) * 4, ((y0 + y) * w + x0 + x) * 4 + 3)];
  return { x0, y0, at };
}

/** Fraction of pixel (x, y) inside the rounded rect [l, r) x [t, b) with corner radius rad (4x4 supersampling). */
function coverage(x, y, l, t, r, b, rad) {
  let n = 0;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      const px = x + (i + 0.5) / 4;
      const py = y + (j + 0.5) / 4;
      if (px < l || py < t || px >= r || py >= b) continue;
      const dx = Math.max(l + rad - px, 0, px - (r - rad));
      const dy = Math.max(t + rad - py, 0, py - (b - rad));
      if (dx * dx + dy * dy <= rad * rad) n++;
    }
  return n / 16;
}

/**
 * Server icons in the OUTPUT list: runs of rows in the sidebar's icon column (x 16..42) with many distinct colors.
 * Ekho's own icons are one flat color plus antialiasing (up to ~44 quantized colors); server images have more.
 * ponytail: color-count heuristic, a flat one-color server icon would be missed; the run logs what it blurred.
 */
function findServerIcons(at) {
  const bg = at(10, 330);
  const runs = [];
  let run = null;
  for (let y = 40; y < 690; y++) {
    const hits = [];
    for (let x = 16; x <= 42; x++) if (diff(at(x, y), bg) > 60) hits.push(at(x, y));
    if (!hits.length) {
      run = null;
      continue;
    }
    if (!run) runs.push((run = { y0: y, y1: y, colors: new Set() }));
    run.y1 = y;
    for (const p of hits) run.colors.add(p.map((c) => c >> 4).join());
  }
  return runs.filter((r) => r.colors.size >= 48 && r.y1 - r.y0 >= 14);
}

/** Heavy blur (6 box passes) of window-relative rect x0..x1, y0..y1; returns a reader of the result. */
function blurred(at, x0, y0, x1, y1, r = 4) {
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  let buf = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) buf.push(at(x0 + x, y0 + y));
  for (let pass = 0; pass < 6; pass++) {
    const horizontal = pass % 2 === 0;
    const next = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const sum = [0, 0, 0];
        let n = 0;
        for (let d = -r; d <= r; d++) {
          const xx = horizontal ? x + d : x;
          const yy = horizontal ? y : y + d;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const p = buf[yy * w + xx];
          sum[0] += p[0];
          sum[1] += p[1];
          sum[2] += p[2];
          n++;
        }
        next.push(sum.map((c) => c / n));
      }
    buf = next;
  }
  return (x, y) => buf[(Math.max(y0, Math.min(y1, y)) - y0) * w + (Math.max(x0, Math.min(x1, x)) - x0)];
}

/** Window-relative reader with every server icon replaced by a blurred disc of the same size. */
function blurServerIcons(at, name) {
  const patches = new Map();
  const bg = at(10, 330);
  for (const { y0, y1 } of findServerIcons(at)) {
    let x0 = Infinity,
      x1 = -1;
    for (let y = y0; y <= y1; y++)
      for (let x = 14; x <= 44; x++)
        if (diff(at(x, y), bg) > 60) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
        }
    const blur = blurred(at, x0, y0, x1, y1);
    const rowBg = at(8, y0);
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    const rad = Math.max(x1 - x0, y1 - y0) / 2 + 0.5;
    for (let y = y0 - 2; y <= y1 + 2; y++)
      for (let x = x0 - 2; x <= x1 + 2; x++) {
        const cov = clamp01(rad - Math.hypot(x - cx, y - cy) + 0.5);
        patches.set(
          `${x},${y}`,
          blur(x, y).map((c, k) => cov * c + (1 - cov) * rowBg[k]),
        );
      }
    console.log(`${name}: blurred a server icon at rows ${y0}-${y1}`);
  }
  return (x, y) => patches.get(`${x},${y}`) ?? at(x, y);
}

function processShot(name, shadow) {
  const file = path.join(rawDir, name + '.png');
  const at = blurServerIcons(findWindow(decode(file), file).at, name);
  const data = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const s = shadow[o + 3] / 255;
      const wx = x - M.l,
        wy = y - M.t;
      const outer = coverage(wx, wy, 0, 0, WIN_W, WIN_H, RADIUS);
      if (outer === 0) {
        data[o + 3] = Math.round(s * 255);
        continue;
      }
      // Content (in the corners: the frame's flat color, so nothing Windows drew there shows), the border, the shadow.
      const inner = coverage(wx, wy, 1, 1, WIN_W - 1, WIN_H - 1, RADIUS - 1);
      const inCorner = Math.min(wx, WIN_W - 1 - wx) < CORNER && Math.min(wy, WIN_H - 1 - wy) < CORNER;
      const c =
        inner === 1 && !inCorner
          ? at(wx, wy)
          : at(Math.max(CORNER, Math.min(WIN_W - 1 - CORNER, wx)), Math.max(CORNER, Math.min(WIN_H - 1 - CORNER, wy)));
      const border = outer - inner;
      const a = inner + border * (BORDER.alpha + (1 - BORDER.alpha) * s) + (1 - outer) * s;
      for (let k = 0; k < 3; k++) data[o + k] = Math.round((inner * c[k] + border * BORDER.alpha * BORDER.gray) / a);
      data[o + 3] = Math.round(a * 255);
    }
  encode(path.join(outDir, name + '.png'), { w: W, h: H, data });
  console.log(`${name}: wrote docs/screenshots/${name}.png (${W}x${H})`);
}

function makeShadow(file) {
  const img = decode(file);
  const { x0, y0 } = findWindow(img, file);
  const alpha = new Float32Array(W * H); // how far the magenta is darkened
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const sx = x0 - M.l + x,
        sy = y0 - M.t + y;
      if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) throw new Error(`${file}: the shadow is cut off; capture more margin`);
      const i = (sy * img.w + sx) * 4;
      if (isBg(img.data[i], img.data[i + 1], img.data[i + 2])) alpha[y * W + x] = clamp01(1 - (img.data[i] + img.data[i + 2]) / 2 / 255);
    }
  const data = Buffer.alloc(W * H * 4); // black
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let a = alpha[y * W + x];
      // The window hides the shadow under its outline and corners: take the strongest shadow nearby.
      const wx = x - M.l,
        wy = y - M.t;
      const inRect = wx >= 0 && wy >= 0 && wx < WIN_W && wy < WIN_H;
      const nearEdge = Math.min(wx, wy, WIN_W - 1 - wx, WIN_H - 1 - wy) < 3;
      const inCorner = Math.min(wx, WIN_W - 1 - wx) < CORNER && Math.min(wy, WIN_H - 1 - wy) < CORNER;
      if (inRect && (nearEdge || inCorner))
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < W && yy < H) a = Math.max(a, alpha[yy * W + xx]);
          }
      data[(y * W + x) * 4 + 3] = Math.round(a * 255);
    }
  encode(shadowFile, { w: W, h: H, data });
  console.log(`wrote ${path.relative(root, shadowFile)}`);
}

app.disableHardwareAcceleration();
app.whenReady().then(() => {
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--shadow') makeShadow(path.resolve(args[1]));
    else {
      const shadow = decode(shadowFile).data;
      const names = args.length
        ? args
        : fs
            .readdirSync(rawDir)
            .filter((f) => f.endsWith('.png'))
            .map((f) => f.slice(0, -4));
      for (const name of names) processShot(name, shadow);
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
  app.quit();
});
