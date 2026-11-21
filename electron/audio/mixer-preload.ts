// Hidden mixer window (sandboxed preload; mixer.html is an empty page). Tab-captures every source main hands
// over, mixes them in Web Audio and feeds two outputs: the local <audio> element ("This Computer") and
// 20 ms PCM frames for Discord (mixer.worklet.js -> 'mixer:pcm' -> main).
import { ipcRenderer } from 'electron';

interface Source {
  stream: MediaStream;
  node: MediaStreamAudioSourceNode;
  gain: GainNode;
}

const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
const master = ctx.createGain();
const local = document.createElement('audio');
const sources = new Map<number, Source>();
const muted = new Set<number>();
/** Latest capture request per source id: a slower, older getUserMedia must not win. */
const pending = new Map<number, number>();
let requests = 0;
let streaming = false;

const fail = (message: string) => ipcRenderer.send('mixer:error', message);

async function start(): Promise<void> {
  const out = ctx.createMediaStreamDestination();
  master.connect(out);
  local.srcObject = out.stream;
  local.muted = true; // until main says 'local' is selected
  if (process.argv.includes('--echo-silent')) local.volume = 0; // test runs: never audible
  document.body.append(local);
  await ctx.audioWorklet.addModule('mixer.worklet.js');
  const pcm = new AudioWorkletNode(ctx, 'echo-pcm-frames', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 2,
    channelCountMode: 'explicit', // mono sources are up-mixed to stereo
    channelInterpretation: 'speakers',
  });
  pcm.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    if (streaming) ipcRenderer.send('mixer:pcm', e.data);
  };
  master.connect(pcm);
  await ctx.resume();
  await local.play();
  ipcRenderer.send('mixer:ready');
}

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
  node.connect(gain).connect(master);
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
  sources.get(id)?.gain.gain.setTargetAtTime(mute ? 0 : 1, ctx.currentTime, 0.015); // short ramp: no click
});

ipcRenderer.on('mixer:local', (_e, on: boolean) => {
  local.muted = !on;
});

ipcRenderer.on('mixer:stream', (_e, on: boolean) => {
  streaming = on;
});

// Preloads run before <body> exists.
window.addEventListener('DOMContentLoaded', () => {
  start().catch((err) => fail(`The audio mixer failed to start, so Echo plays nothing: ${(err as Error).message || err}`));
});
