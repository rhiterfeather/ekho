import { BrowserWindow, ipcMain, powerSaveBlocker, webContents, type WebContents } from 'electron';
import path from 'node:path';
import type { AudioDevices } from '../../shared/audio.ts';
import { LOCAL_OUTPUT } from '../../shared/discord.ts';
import type { AppSettings } from '../../shared/settings.ts';
import { emit, handle, listen } from '../ipc.ts';
import { notify } from '../notify.ts';
import { getSettings, settingsEvents } from '../settings.ts';
import { tabEvents } from '../tabs.ts';
import { FRAME_BYTES } from './opus.ts';

// Main side of the hidden mixer window (mixer.html + mixer-preload.ts): hands it every audio source to
// tab-capture (the main window, where playlists, soundboards and crates play, and every browser tab), forwards tab
// mutes, the "This Computer" selection, the input devices and This Computer's device, and receives the mixed PCM
// frames and the connected audio devices.

let mixer: BrowserWindow | null = null;
let ready = false;
/** Sources to capture by webContents id: the main window and the open browser tabs. */
const sources = new Map<number, WebContents>();
const captured = new Set<number>();
/** Muted tabs, also those not captured yet. */
const muted = new Set<number>();
const sinks = new Set<(pcm: Buffer) => void>();
/** Latest device list from the mixer (the renderer can't list them: device ids are per origin). */
let devices: AudioDevices = { inputs: [], outputs: [], inputState: {} };

function send(channel: string, ...args: unknown[]): void {
  if (ready && mixer && !mixer.isDestroyed()) mixer.webContents.send(channel, ...args);
}

/**
 * Subscribes to the mix: 20 ms frames of 48 kHz stereo s16le PCM (FRAME_BYTES each). The mixer only streams
 * frames while someone is subscribed. Returns the unsubscribe function.
 */
export function onPcm(sink: (pcm: Buffer) => void): () => void {
  sinks.add(sink);
  send('mixer:stream', true);
  keepAwake();
  return () => {
    sinks.delete(sink);
    send('mixer:stream', sinks.size > 0);
    keepAwake();
  };
}

/**
 * The PC must not idle-sleep while the mix streams to Discord. Chromium already keeps it awake while a page is
 * audible, but with This Computer off nothing here is. Otherwise Ekho lets the PC sleep.
 */
let blocker: number | null = null;
function keepAwake(): void {
  if (sinks.size && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  else if (!sinks.size && blocker !== null) {
    powerSaveBlocker.stop(blocker);
    blocker = null;
  }
}

/** Whether the mixer currently captures the webContents with this id (self-test). */
export function isCaptured(id: number): boolean {
  return captured.has(id);
}

/** The latest audio device list and input states from the mixer (self-test). */
export function audioDevices(): AudioDevices {
  return devices;
}

/** The mixer window's webContents (self-test). */
export function mixerContents(): WebContents | null {
  return mixer && !mixer.isDestroyed() ? mixer.webContents : null;
}

function capture(id: number): void {
  const wc = sources.get(id);
  if (!ready || !mixer || !wc || wc.isDestroyed()) return;
  try {
    // Valid for 10 s and only for the mixer: used right away.
    mixer.webContents.send('mixer:capture', id, wc.getMediaSourceId(mixer.webContents));
  } catch (err) {
    notify('error', `Audio capture failed: ${(err as Error).message}`);
  }
}

function addSource(wc: WebContents): void {
  sources.set(wc.id, wc);
  capture(wc.id);
}

function dropSource(id: number): void {
  sources.delete(id);
  captured.delete(id);
  muted.delete(id);
  send('mixer:drop', id);
}

const localOn = () => getSettings().outputs.includes(LOCAL_OUTPUT);
const sendDevicesWanted = (s: AppSettings = getSettings()) => send('mixer:devices-wanted', s.inputs, s.localDevice);

export function registerAudio(win: BrowserWindow): void {
  const mainWc = win.webContents;
  const m = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'mixer-preload.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      // Test runs never play anything on the speakers.
      additionalArguments: process.env['EKHO_SMOKE'] === '1' ? ['--ekho-silent'] : [],
    },
  });
  mixer = m;
  const mwc = m.webContents;
  const fromMixer = (e: Electron.IpcMainEvent) => e.sender === mwc;

  mwc.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') console.log(`[mixer:${e.level}] ${e.message}`);
  });
  mwc.on('preload-error', (_e, _file, err) => notify('error', `Audio failed to start. Restart Ekho to try again. (${err.message})`));
  mwc.on('did-fail-load', (_e, _code, desc) => notify('error', `Audio failed to load. Restart Ekho to try again. (${desc})`));
  // ponytail: fixed cap (3 crashes a minute), then the mixer stays down until Ekho restarts.
  let crashes: number[] = [];
  mwc.on('render-process-gone', (_e, d) => {
    ready = false;
    captured.clear();
    // Destroyed: Ekho is quitting and the mixer went with it (as for the main window in main.ts).
    if (d.reason === 'clean-exit' || mwc.isDestroyed()) return;
    const now = Date.now();
    crashes = [...crashes.filter((t) => now - t < 60_000), now];
    if (crashes.length > 3) {
      notify('error', `Audio keeps stopping and has been turned off. Restart Ekho to try again. (${d.reason})`);
      return;
    }
    notify('error', `Audio stopped (${d.reason}). Restarting it.`);
    mwc.reload();
  });
  void m.loadFile(path.join(__dirname, 'mixer.html'));

  // Ready (also after a crash restart): bring the mixer up to date and capture everything.
  ipcMain.on('mixer:ready', (e) => {
    if (!fromMixer(e)) return;
    ready = true;
    send('mixer:local', localOn());
    send('mixer:stream', sinks.size > 0);
    sendDevicesWanted();
    for (const id of muted) send('mixer:set-muted', id, true);
    for (const id of sources.keys()) capture(id);
  });
  ipcMain.on('mixer:captured', (e, id: number) => {
    if (fromMixer(e)) captured.add(id);
  });
  ipcMain.on('mixer:ended', (e, id: number) => {
    if (!fromMixer(e)) return;
    captured.delete(id);
    console.log(`audio: capture of ${id} ended unexpectedly; capturing it again`);
    setTimeout(() => capture(id), 1000);
  });
  ipcMain.on('mixer:error', (e, message: string) => {
    if (fromMixer(e)) notify('error', String(message));
  });
  ipcMain.on('mixer:devices', (e, next: AudioDevices) => {
    if (!fromMixer(e)) return;
    devices = next;
    emit(mainWc, 'mixer:devices', devices);
  });
  handle('mixer:get-devices', () => devices);
  ipcMain.on('mixer:pcm', (e, data: ArrayBuffer) => {
    if (!fromMixer(e) || !sinks.size) return;
    const pcm = Buffer.from(data);
    if (pcm.length !== FRAME_BYTES) return;
    for (const sink of sinks) sink(pcm);
  });

  // The browser tabs' mute buttons (main renderer).
  listen('mixer:set-muted', (e, id: unknown, mute: unknown) => {
    if (e.sender !== mainWc || typeof id !== 'number' || typeof mute !== 'boolean') return;
    if (mute) muted.add(id);
    else muted.delete(id);
    send('mixer:set-muted', id, mute);
  });

  // Live input volume while its slider is dragged (the settings save it on release).
  listen('mixer:input-volume', (e, key: unknown, volume: unknown) => {
    if (e.sender !== mainWc || typeof key !== 'string' || typeof volume !== 'number' || !(volume >= 0 && volume <= 1)) return;
    send('mixer:input-volume', key, volume);
  });

  settingsEvents.on('changed', (next: AppSettings, prev: AppSettings) => {
    send('mixer:local', localOn());
    if (JSON.stringify([next.inputs, next.localDevice]) !== JSON.stringify([prev.inputs, prev.localDevice])) sendDevicesWanted(next);
  });

  // The main window as early as possible, and again after every (re)load.
  addSource(mainWc);
  mainWc.on('did-finish-load', () => capture(mainWc.id));
  tabEvents.on('opened', (id) => {
    const wc = webContents.fromId(id);
    if (wc) addSource(wc);
  });
  tabEvents.on('closed', dropSource);

  // The hidden window must never keep the app alive.
  win.on('closed', () => {
    ready = false;
    mixer = null;
    if (!m.isDestroyed()) m.destroy();
  });
}
