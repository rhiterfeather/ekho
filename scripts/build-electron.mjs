// Bundles the Electron main process + preloads with esbuild and copies html/worklet assets.
// Usage: node scripts/build-electron.mjs [--outdir <dir>] [--watch]
import { build, context } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const watch = args.includes('--watch');
const outIdx = args.indexOf('--outdir');
const outdir = path.resolve(root, outIdx >= 0 ? args[outIdx + 1] : 'dist-electron');
const src = path.join(root, 'electron');

function walk(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

function copyAssets() {
  fs.mkdirSync(outdir, { recursive: true });
  for (const f of walk(src)) if (f.endsWith('.html') || f.endsWith('.worklet.js')) fs.copyFileSync(f, path.join(outdir, path.basename(f)));
}

const common = { absWorkingDir: root, outdir, bundle: true, platform: 'node', format: 'cjs', sourcemap: true, logLevel: 'warning' };
const mainOpts = { ...common, entryPoints: [path.join(src, 'main.ts')], target: 'node22', packages: 'external' };
// Sandboxed preloads can only require('electron'), so everything else is bundled in.
const preloadOpts = () => ({
  ...common,
  entryPoints: walk(src)
    .filter((f) => /(^|[\\/])preload\.ts$|-preload\.ts$/.test(f))
    .map((f) => ({ in: f, out: path.basename(f, '.ts') })),
  target: 'node22',
  external: ['electron'],
});

fs.mkdirSync(outdir, { recursive: true });
if (watch) {
  const rebuilt = (name) => ({
    name: 'log',
    setup: (b) =>
      b.onEnd((r) => console.log(`[build-electron] ${name} rebuilt${r.errors.length ? ` with ${r.errors.length} error(s)` : ''}`)),
  });
  const ctxs = await Promise.all([
    context({ ...mainOpts, plugins: [rebuilt('main')] }),
    context({ ...preloadOpts(), plugins: [rebuilt('preload')] }),
  ]);
  await Promise.all(ctxs.map((c) => c.watch()));
  copyAssets();
  // Assets are tiny: re-copy on any change under electron/.
  fs.watch(src, { recursive: true }, () => {
    try {
      copyAssets();
    } catch {
      /* file mid-write */
    }
  });
} else {
  await Promise.all([build(mainOpts), build(preloadOpts())]);
  copyAssets();
  console.log(`[build-electron] built into ${path.relative(root, outdir) || '.'}`);
}
