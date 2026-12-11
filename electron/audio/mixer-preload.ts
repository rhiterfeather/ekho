// Hidden mixer window (sandboxed preload; mixer.html is an empty page). Tab-captures every source main hands
// over plus the audio input devices in the settings, mixes them in Web Audio and feeds two outputs: the context
// output ("This Computer", on the chosen device) and 20 ms PCM frames for Discord (mixer.worklet.js ->
// 'mixer:pcm' -> main).
//
//   tab sources ──gain(mute)──┬──────────────────────────> toDiscord -> PCM frames
//                             └──────────────────────────> toLocal   -> localOut (on/off) -> ctx.destination (setSinkId)
//   inputs ──gain(volume/mute)┬─> toDiscord
//                             └─gain(Include in This Computer output)─> toLocal
import { contextBridge, ipcRenderer } from 'electron';
import { findDevice, type AudioDevice } from '../../shared/audio.ts';
import type { AudioInput } from '../../shared/settings.ts';

interface Source {
  stream: MediaStream;
  node: MediaStreamAudioSourceNode;
  gain: GainNode;
}

interface OpenInput {
  /** The device id it was opened with (the saved one may be stale, see findDevice). */
  id: string;
  stream: MediaStream;
  gain: GainNode;
  local: GainNode;
}

const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
const toDiscord = ctx.createGain();
const toLocal = ctx.createGain();
/** Plays "This Computer" straight from the context: a MediaStream in an <audio> element needed seconds to settle after launch. */
const localOut = ctx.createGain();
const silent = process.argv.includes('--ekho-silent'); // test runs: never audible
// AudioContext.setSinkId is missing from the DOM typings.
const output = ctx as AudioContext & { sinkId: string | { type: string }; setSinkId(id: string): Promise<void> };
const sources = new Map<number, Source>();
const muted = new Set<number>();
/** Latest capture request per source id: a slower, older getUserMedia must not win. */
const pending = new Map<number, number>();
let requests = 0;
let streaming = false;
let pcm: AudioWorkletNode | null = null;

/** Input devices by their saved device id, and the settings they should follow. */
const inputs = new Map<string, OpenInput>();
let wantedInputs: AudioInput[] = [];
let wantedDevice: AudioDevice | null = null;

const fail = (message: string) => ipcRenderer.send('mixer:error', message);
const ramp = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, ctx.currentTime, 0.015); // short: no click

async function start(): Promise<void> {
  localOut.gain.value = 0; // until main says 'local' is selected
  const speakers = ctx.createGain();
  speakers.gain.value = silent ? 0 : 1;
  toLocal.connect(localOut).connect(speakers).connect(ctx.destination);
  await ctx.audioWorklet.addModule('mixer.worklet.js');
  pcm = new AudioWorkletNode(ctx, 'ekho-pcm-frames', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 2,
    channelCountMode: 'explicit', // mono sources are up-mixed to stereo
    channelInterpretation: 'speakers',
  });
  pcm.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    if (streaming) ipcRenderer.send('mixer:pcm', e.data); // drops frames already in flight when streaming stopped
  };
  pcm.port.postMessage(streaming);
  toDiscord.connect(pcm);
  await ctx.resume();
  navigator.mediaDevices.addEventListener('devicechange', () => queue(syncDevices));
  ipcRenderer.send('mixer:ready');
}

// --- Tab sources -----------------------------------------------------------------------------------------

function remove(id: number): void {
  const s = sources.get(id);
  if (!s) return;
  sources.delete(id);
  s.gain.disconnect();
  for (const t of s.stream.getTracks()) t.stop();
}

ipcRenderer.on('mixer:capture', async (_e, id: number, mediaSourceId: string) => {
  const request = ++requests;
  pending.set(id, request);
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: mediaSourceId } },
      video: false,
    } as unknown as MediaStreamConstraints);
  } catch (err) {
    if (pending.get(id) === request) fail(`Audio capture failed: ${(err as Error).message || err}`);
    return;
  }
  if (pending.get(id) !== request) {
    for (const t of stream.getTracks()) t.stop(); // superseded or dropped meanwhile
    return;
  }
  remove(id); // a re-capture replaces the old stream
  const node = ctx.createMediaStreamSource(stream);
  const gain = ctx.createGain();
  gain.gain.value = muted.has(id) ? 0 : 1;
  node.connect(gain);
  gain.connect(toDiscord);
  gain.connect(toLocal);
  sources.set(id, { stream, node, gain });
  stream.getAudioTracks()[0]?.addEventListener('ended', () => {
    if (sources.get(id)?.stream !== stream) return;
    remove(id);
    ipcRenderer.send('mixer:ended', id);
  });
  ipcRenderer.send('mixer:captured', id);
});

ipcRenderer.on('mixer:drop', (_e, id: number) => {
  pending.delete(id);
  remove(id);
});

ipcRenderer.on('mixer:set-muted', (_e, id: number, mute: boolean) => {
  if (mute) muted.add(id);
  else muted.delete(id);
  const s = sources.get(id);
  if (s) ramp(s.gain, mute ? 0 : 1);
});

ipcRenderer.on('mixer:local', (_e, on: boolean) => {
  localOut.gain.value = on ? 1 : 0;
});

ipcRenderer.on('mixer:stream', (_e, on: boolean) => {
  streaming = on;
  pcm?.port.postMessage(on);
});

// --- Input devices and the This Computer device ----------------------------------------------------------

/** Device work runs one at a time: opening a device is async and settings or devices may change meanwhile. */
let chain = Promise.resolve();
function queue(job: () => Promise<void>): void {
  chain = chain.then(job).catch((err) => fail(`Could not update the audio devices: ${(err as Error).message || err}`));
}

async function listDevices(): Promise<{ inputs: AudioDevice[]; outputs: AudioDevice[] }> {
  const all = await navigator.mediaDevices.enumerateDevices();
  // 'default' and 'communications' are Windows aliases of real devices; "System default" covers them.
  const of = (kind: MediaDeviceKind) =>
    all
      .filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d) => ({ id: d.deviceId, label: d.label || 'Unnamed device' }));
  return { inputs: of('audioinput'), outputs: of('audiooutput') };
}

function closeInput(key: string): void {
  const o = inputs.get(key);
  if (!o) return;
  inputs.delete(key);
  o.gain.disconnect();
  o.local.disconnect();
  for (const t of o.stream.getTracks()) t.stop();
}

async function openInput(id: string): Promise<OpenInput> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Voice processing would treat music as noise to remove.
    audio: {
      deviceId: { exact: id },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
    },
    video: false,
  });
  const gain = ctx.createGain();
  const localGain = ctx.createGain();
  gain.gain.value = 0; // set right after
  localGain.gain.value = 0;
  ctx.createMediaStreamSource(stream).connect(gain);
  gain.connect(toDiscord);
  gain.connect(localGain).connect(toLocal);
  // Unplugged: forget it so the next devicechange reopens it once it is back.
  stream.getAudioTracks()[0]?.addEventListener('ended', () => queue(syncDevices));
  return { id, stream, gain, local: localGain };
}

/** Opens, closes and updates inputs to match the settings and the connected devices; points This Computer at its device. */
async function syncDevices(): Promise<void> {
  const devices = await listDevices();
  const inputState: Record<string, string> = {};
  for (const key of [...inputs.keys()]) if (!wantedInputs.some((i) => i.deviceId === key)) closeInput(key);
  for (const want of wantedInputs) {
    const device = findDevice(devices.inputs, want.deviceId, want.label);
    let open = inputs.get(want.deviceId);
    if (open && (!device || open.id !== device.id || open.stream.getAudioTracks()[0]?.readyState === 'ended')) {
      closeInput(want.deviceId);
      open = undefined;
    }
    if (!device) {
      inputState[want.deviceId] = 'missing';
      continue;
    }
    if (!open) {
      try {
        open = await openInput(device.id);
        inputs.set(want.deviceId, open);
      } catch (err) {
        inputState[want.deviceId] = (err as Error).message || String(err);
        continue;
      }
    }
    ramp(open.gain, want.muted ? 0 : want.volume);
    ramp(open.local, want.local ? 1 : 0);
    inputState[want.deviceId] = 'ok';
  }

  // This Computer's device: the saved one when connected, else the system default ('').
  const sink = wantedDevice ? (findDevice(devices.outputs, wantedDevice.id, wantedDevice.label)?.id ?? '') : '';
  if (output.sinkId !== sink) {
    try {
      await output.setSinkId(sink);
    } catch (err) {
      fail(`Could not play on the chosen device. Using the system default instead. (${(err as Error).message || err})`);
      await output.setSinkId('').catch(() => undefined);
    }
  }
  ipcRenderer.send('mixer:devices', { ...devices, inputState });
}

ipcRenderer.on('mixer:devices-wanted', (_e, next: AudioInput[], device: AudioDevice | null) => {
  wantedInputs = next;
  wantedDevice = device;
  queue(syncDevices);
});

/** While a volume slider is dragged (saved to the settings when released). */
ipcRenderer.on('mixer:input-volume', (_e, key: string, volume: number) => {
  const open = inputs.get(key);
  const want = wantedInputs.find((i) => i.deviceId === key);
  if (open && want && !want.muted) ramp(open.gain, volume);
});

// Test runs (silent): the self-test reads the local mix's loudest sample over 1 s (the speakers are at volume 0).
if (silent) {
  const meter = ctx.createAnalyser();
  toLocal.connect(meter);
  contextBridge.exposeInMainWorld('__ekhoTest', {
    sinkId: () => output.sinkId,
    localState: () => ({ on: localOut.gain.value === 1, running: ctx.state === 'running' }),
    localPeak: async () => {
      const buf = new Float32Array(meter.fftSize);
      let max = 0;
      for (const end = Date.now() + 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) {
        meter.getFloatTimeDomainData(buf);
        for (const v of buf) max = Math.max(max, Math.abs(v));
      }
      return max;
    },
  });
}

// Preloads run before <body> exists.
window.addEventListener('DOMContentLoaded', () => {
  start().catch((err) => fail(`Audio failed to start. Restart Ekho to try again. (${(err as Error).message || err})`));
});
