// Dev: esbuild watch for the main process + `ng serve` + Electron (restarted when the main bundle rebuilds).
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPath = createRequire(import.meta.url)('electron');
const PORT = '4280'; // not Angular's default 4200, so Echo's dev server can run beside other Angular projects
const URL_ = `http://localhost:${PORT}`;
const children = new Set();

function run(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  children.add(child);
  child.on('exit', () => children.delete(child));
  child.stdout.on('data', (d) => process.stdout.write(d));
  child.stderr.on('data', (d) => process.stderr.write(d));
  return child;
}

function kill(child) {
  if (!child.pid || child.exitCode !== null) return;
  // Windows has no process groups: kill the whole tree.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}

function shutdown(code) {
  for (const c of children) kill(c);
  process.exit(code);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const up = () =>
  new Promise((resolve) =>
    http
      .get(URL_, (r) => {
        r.resume();
        resolve(r.statusCode === 200);
      })
      .on('error', () => resolve(false)),
  );

let electron = null;
let restarting = false;
let restartTimer = null;

function startElectron() {
  const env = { ...process.env, ECHO_DEV_URL: URL_ };
  delete env.ELECTRON_RUN_AS_NODE; // set by some terminals (VS Code); would make Electron run as plain Node
  electron = run(electronPath, ['.'], { env });
  const mine = electron;
  mine.on('exit', (code) => {
    if (electron === mine && !restarting) shutdown(code ?? 0); // closed by the user
  });
}

function restartElectron() {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (!electron) return;
    restarting = true;
    const old = electron;
    kill(old);
    old.once('exit', () => {
      restarting = false;
      startElectron();
    });
  }, 300);
}

const watcher = run(process.execPath, ['scripts/build-electron.mjs', '--watch']);
// Not after a failed build (`rebuilt with N error(s)`): the old bundle would just restart.
watcher.stdout.on('data', (d) => {
  const s = String(d);
  if (electron && /rebuilt/.test(s) && !/rebuilt with/.test(s)) restartElectron();
});
run(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'serve', '--port', PORT]);

const deadline = Date.now() + 180_000;
while (!(await up())) {
  if (Date.now() > deadline) {
    console.error('ng serve did not come up');
    shutdown(1);
  }
  await new Promise((r) => setTimeout(r, 500));
}
startElectron();
