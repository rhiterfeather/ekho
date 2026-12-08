import { app, BrowserWindow, dialog, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { registerAudio } from './audio/mixer.ts';
import { selfTestAudio } from './audio/selftest.ts';
import { registerDiscord } from './discord.ts';
import { emit } from './ipc.ts';
import { registerLibrary } from './library.ts';
import { registerMediaProtocol, registerMediaScheme } from './media-protocol.ts';
import { notify, setNotifyTarget } from './notify.ts';
import { botIconPath, registerSettings } from './settings.ts';
import { registerStore } from './store.ts';
import { registerTabs } from './tabs.ts';
import { registerUpdater } from './updater.ts';

const env = process.env;
const smoke = env['EKHO_SMOKE'] === '1';

// Copies of renderer tokens (src/styles.scss), which don't reach the main process: change both together.
const COLORS = {
  backdrop: '#1f1b16', // --bg-0
  frame: '#2b251d', // --bg-chrome
  textDim: '#d5c4a1', // --text-dim
};

// Without a handler Electron shows a modal dialog for every uncaught main-process error (e.g. bugs inside
// dependencies' networking). Log it and toast once instead; test runs fail loudly so it gets noticed.
let crashToasted = false;
process.on('uncaughtException', (err) => {
  console.error('[main] uncaught exception:', err);
  if (smoke) {
    console.log(`EKHO_SMOKE_FAIL uncaught main-process exception: ${err.message}`);
    app.exit(1);
  } else if (!crashToasted) {
    crashToasted = true;
    notify('error', `Something went wrong in the background. If anything stops working, restart Ekho. (${err.message})`);
  }
});

// Isolated runs (tests, parallel agents) set EKHO_USER_DATA and must not fight over the single-instance lock.
if (env['EKHO_USER_DATA']) app.setPath('userData', path.resolve(env['EKHO_USER_DATA']));
// Test runs never open real microphones or virtual cables: Chromium's fake devices (a beeping input) stand in.
if (smoke) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
registerMediaScheme();

let mainWindow: BrowserWindow | null = null;

if (!env['EKHO_USER_DATA'] && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
}

function start(): void {
  registerSettings();
  registerStore();
  registerMediaProtocol();

  const win = createWindow();
  mainWindow = win;
  setNotifyTarget(win);
  registerLibrary(win);
  registerTabs(win);
  registerAudio(win);
  registerDiscord(win);
  registerUpdater(win);
  // The library starts scanning/watching when the renderer loads it ('store:load').

  // The hidden mixer window must not keep the app alive.
  win.on('closed', () => app.quit());
  if (smoke) runSmoke(win);
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: COLORS.backdrop,
    // Windows 11 outlines every window in light gray; paint that line the frame's color so it disappears.
    accentColor: COLORS.frame,
    icon: botIconPath(),
    titleBarStyle: 'hidden',
    // The tab bar's height.
    titleBarOverlay: { color: COLORS.frame, symbolColor: COLORS.textDim, height: 40 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  // EKHO_SMOKE_SHOW=1: a visible test window (page visibility/focus timing like a real session; test tabs stay muted).
  if (!smoke || env['EKHO_SMOKE_SHOW'] === '1') win.once('ready-to-show', () => win.show());

  const wc = win.webContents;
  for (const ev of ['minimize', 'restore', 'hide', 'show'] as const)
    win.on(ev as 'show', () => emit(wc, 'app:window-shown', win.isVisible() && !win.isMinimized()));
  wc.on('will-navigate', (e, url) => {
    if (url !== wc.getURL()) e.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('console-message', (e) => {
    console.log(`[renderer:${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`);
  });
  // A crashed renderer leaves a blank window while the mixer and Discord keep running: bring the UI back.
  // Same cap as the mixer (3 crashes a minute): a renderer that crashes on load must not reload forever.
  let crashes: number[] = [];
  wc.on('render-process-gone', (_e, d) => {
    console.error(`[main] renderer gone: ${d.reason}`);
    // Destroyed: the window closed (quitting) and its renderer went with it.
    if (smoke || d.reason === 'clean-exit' || wc.isDestroyed()) return;
    const now = Date.now();
    crashes = [...crashes.filter((t) => now - t < 60_000), now];
    if (crashes.length > 3) {
      dialog.showErrorBox('Ekho stopped', `Ekho's window keeps crashing (${d.reason}). Restart Ekho to try again.`);
      app.quit();
      return;
    }
    wc.reload();
  });

  const route = smoke ? env['EKHO_SMOKE_ROUTE']?.replace(/^\/?/, '') : undefined;
  const hash = route ? `/${route}` : undefined;
  if (env['EKHO_DEV_URL']) {
    void win.loadURL(env['EKHO_DEV_URL'] + (hash ? `#${hash}` : ''));
  } else {
    const dir = env['EKHO_RENDERER_DIR'] ? path.resolve(env['EKHO_RENDERER_DIR']) : path.join(app.getAppPath(), 'dist', 'ekho', 'browser');
    void win.loadFile(path.join(dir, 'index.html'), hash ? { hash } : undefined);
  }
  return win;
}

/** EKHO_SMOKE: load, wait, optionally screenshot, then exit 0 (EKHO_SMOKE_OK) or 1 (EKHO_SMOKE_FAIL <reason>). */
function runSmoke(win: BrowserWindow): void {
  const wc = win.webContents;
  const failures: string[] = [];
  const fail = (reason: string) => failures.push(reason);
  wc.on('console-message', (e) => {
    if (e.level === 'error') fail(`renderer console error: ${e.message}`);
  });
  wc.on('preload-error', (_e, file, err) => fail(`preload error in ${file}: ${err.message}`));
  wc.on('render-process-gone', (_e, d) => fail(`render process gone: ${d.reason}`));
  wc.on('did-fail-load', (_e, code, desc, url) => fail(`load failed: ${desc} (${code}) ${url}`));

  const finish = () => {
    if (failures.length) {
      console.log(`EKHO_SMOKE_FAIL ${failures.join(' | ')}`);
      app.exit(1);
    } else {
      console.log('EKHO_SMOKE_OK');
      app.exit(0);
    }
  };
  // Hard stop so a hung load can never leave a test run hanging.
  setTimeout(
    () => {
      fail('timeout waiting for did-finish-load');
      finish();
    },
    60_000 + Number(env['EKHO_SMOKE_HOLD'] ?? 3000),
  ).unref();

  wc.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, Number(env['EKHO_SMOKE_HOLD'] ?? 3000)));
    const audioFailure = await selfTestAudio(win); // EKHO_SELFTEST_AUDIO=1 only
    if (audioFailure) fail(audioFailure);
    // EKHO_SMOKE_SCRIPT: a JS file evaluated in the renderer (may return a promise). Its result is logged;
    // a throw/rejection or any console.error fails the run. Dev builds expose `ng.getComponent(el)`.
    const script = env['EKHO_SMOKE_SCRIPT'];
    if (script) {
      try {
        const result = await wc.executeJavaScript(fs.readFileSync(path.resolve(script), 'utf8'), true);
        console.log(`EKHO_SMOKE_SCRIPT_RESULT ${JSON.stringify(result) ?? 'undefined'}`);
      } catch (err) {
        fail(`smoke script failed: ${(err as Error).message}`);
      }
    }
    const shot = env['EKHO_SMOKE_SCREENSHOT'];
    if (shot) {
      try {
        const img = await wc.capturePage();
        fs.mkdirSync(path.dirname(path.resolve(shot)), { recursive: true });
        fs.writeFileSync(shot, img.toPNG());
      } catch (err) {
        fail(`screenshot failed: ${(err as Error).message}`);
      }
    }
    finish();
  });
}
