// Isolated headless-ish test run. Everything lives in .build-check/<name>/, so parallel agents never collide.
// Usage: node scripts/smoke.mjs <name> [--route /x] [--screenshot file.png] [--hold ms] [--fresh]
//                               [--script file.js] [--no-library] [--no-build] [--env KEY=VALUE]... [--app Ekho.exe]
// --app runs a packaged build (release/win-unpacked/Ekho.exe: its fuses, asar and bundled renderer) instead of building one.
// --script runs file.js in the renderer after --hold, before the screenshot (see EKHO_SMOKE_SCRIPT in main.ts).
// Exits with the app's exit code (0 = EKHO_SMOKE_OK).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const name = args[0];
if (!name || name.startsWith('--')) {
  console.error(
    'usage: node scripts/smoke.mjs <name> [--route /x] [--screenshot f.png] [--hold ms] [--fresh] [--no-library] [--no-build] [--env K=V] [--app Ekho.exe]',
  );
  process.exit(2);
}
const flag = (f) => args.includes(f);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
const extraEnv = {};
args.forEach((a, i) => {
  if (a !== '--env') return;
  const [k, ...v] = (args[i + 1] ?? '').split('=');
  if (k) extraEnv[k] = v.join('=');
});

const base = path.join(root, '.build-check', name);
const renderer = path.join(base, 'renderer');
const electronOut = path.join(base, 'electron');
const library = path.join(base, 'library');
const userData = path.join(base, 'userData');

function run(cmd, cmdArgs, env = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) {
    console.error(`smoke: ${path.basename(cmdArgs[0] ?? cmd)} failed (${r.status ?? r.error})`);
    process.exit(r.status || 1);
  }
}

// 16-bit mono 44.1 kHz sine, quiet.
function wav(file, freq, seconds) {
  const rate = 44100;
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 0.05 * 32767), 44 + i * 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}

if (flag('--fresh')) fs.rmSync(base, { recursive: true, force: true });

const packaged = opt('--app') && path.resolve(root, opt('--app'));
if (!flag('--no-build') && !packaged) {
  run(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build', '--configuration', 'development', '--output-path', renderer], {
    CI: '1',
  });
  run(process.execPath, ['scripts/build-electron.mjs', '--outdir', electronOut]);
}

if (!flag('--no-library') && !fs.existsSync(path.join(library, 'notes.txt'))) {
  const files = [
    ['Ambience/Rain.wav', 220, 6],
    ['Ambience/Forest Night.wav', 262, 8],
    ['Music/Tavern Theme.wav', 330, 5],
    ['Music/Battle/Drums.wav', 110, 4],
    ['SFX/Door Creak.wav', 440, 3],
    ['SFX/Sword Clash.wav', 880, 3],
  ];
  for (const [f, hz, s] of files) wav(path.join(library, f), hz, s);
  fs.writeFileSync(path.join(library, 'notes.txt'), 'not audio: must be ignored\n');
  fs.mkdirSync(path.join(library, 'Empty Folder'), { recursive: true });
}

const env = { ...process.env, EKHO_SMOKE: '1', EKHO_USER_DATA: userData };
if (!packaged) env.EKHO_RENDERER_DIR = path.join(renderer, 'browser');
delete env.ELECTRON_RUN_AS_NODE;
if (!flag('--no-library')) env.EKHO_LIBRARY = library;
else fs.rmSync(path.join(userData, 'settings.json'), { force: true }); // a previous run's library must not leak in
if (opt('--route')) {
  // Git Bash rewrites arguments starting with '/' into Windows paths (C:/Program Files/Git/playlists).
  if (/^[A-Za-z]:/.test(opt('--route'))) {
    console.error(
      `smoke: --route "${opt('--route')}" was rewritten by the shell; pass it without the leading slash (--route playlists/<id>)`,
    );
    process.exit(2);
  }
  env.EKHO_SMOKE_ROUTE = opt('--route');
}
if (opt('--hold')) env.EKHO_SMOKE_HOLD = opt('--hold');
if (opt('--screenshot')) env.EKHO_SMOKE_SCREENSHOT = path.resolve(root, opt('--screenshot'));
if (opt('--script')) env.EKHO_SMOKE_SCRIPT = path.resolve(root, opt('--script'));
Object.assign(env, extraEnv);

const r = packaged
  ? spawnSync(packaged, [], { cwd: root, stdio: 'inherit', env })
  : spawnSync(createRequire(import.meta.url)('electron'), [path.join(electronOut, 'main.js')], { cwd: root, stdio: 'inherit', env });
process.exit(r.status ?? 1);
