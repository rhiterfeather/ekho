import { WebContentsView, type BrowserWindow } from 'electron';
import { LOCAL_OUTPUT } from '../../shared/discord.ts';
import { getSettings, updateSettings } from '../settings.ts';
import { tabEvents } from '../tabs.ts';
import { audioDevices, isCaptured, mixerContents, onPcm } from './mixer.ts';
import { createOpusFeed } from './opus.ts';

// EKHO_SELFTEST_AUDIO=1 smoke runs: proves the mixer path without making a sound. Quiet tones play in the main
// window (a library WAV, like playlists do) and in a test tab, both captured and with their own output muted,
// while "This Computer" is deselected and the mixer's local output is at volume 0 anyway (test runs).

const MAIN_HZ = 330; // smoke library: Music/Tavern Theme.wav (amplitude 0.05)
const TAB_HZ = 1000; // test tab oscillator (amplitude 0.02)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(ok: () => boolean, what: string): Promise<void> {
  for (const end = Date.now() + 15_000; !ok(); await sleep(50)) if (Date.now() > end) throw new Error(what);
}

/** Loudest sample (0..1) in the left channel. */
function peak(frames: Buffer[]): number {
  let m = 0;
  for (const f of frames) for (let i = 0; i < f.length; i += 4) m = Math.max(m, Math.abs(f.readInt16LE(i)) / 32768);
  return m;
}

/** Amplitude (0..1) of the `hz` component in the left channel of 48 kHz stereo s16le frames (Goertzel). */
function tone(frames: Buffer[], hz: number): number {
  const k = 2 * Math.cos((2 * Math.PI * hz) / 48000);
  let s1 = 0;
  let s2 = 0;
  let n = 0;
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 4, n++) {
      const s = f.readInt16LE(i) / 32768 + k * s1 - s2;
      s2 = s1;
      s1 = s;
    }
  }
  return n ? (2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2))) / n : 0;
}

async function run(win: BrowserWindow): Promise<string> {
  const main = win.webContents;
  const mixer = mixerContents();
  if (!mixer) throw new Error('no mixer window');
  await waitFor(() => isCaptured(main.id), 'the main window was never captured');

  // "This Computer" follows the selected outputs; test runs keep it at volume 0. Deselected for the rest of the test.
  const outputsBefore = getSettings().outputs;
  const local = async (outputs: string[]) => {
    updateSettings({ outputs });
    await sleep(150);
    return mixer.executeJavaScript('(({ muted, volume, paused }) => ({ muted, volume, paused }))(document.querySelector("audio"))');
  };
  const localOn = await local([LOCAL_OUTPUT]);
  const localOff = await local([]);
  if (localOn.muted || localOn.paused || localOn.volume !== 0 || !localOff.muted) {
    throw new Error(`local output state is wrong: ${JSON.stringify({ localOn, localOff })}`);
  }

  let frames: Buffer[] = [];
  let recording = false;
  const unsubscribe = onPcm((f) => {
    if (recording) frames.push(f);
  });
  const record = async () => {
    frames = [];
    recording = true;
    await sleep(1000);
    recording = false;
    return frames;
  };

  const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  const tab = view.webContents;
  try {
    // Muting a webContents only silences its own output; the tab capture still receives the audio.
    main.setAudioMuted(true);
    tab.setAudioMuted(true);
    await tab.loadURL('data:text/html,<title>Ekho audio self-test</title>');
    tabEvents.emit('opened', tab.id);
    await waitFor(() => isCaptured(tab.id), 'the test tab was never captured');

    await main.executeJavaScript(
      `(() => {
      const a = new Audio('ekho-media://library/Music/Tavern%20Theme.wav');
      a.loop = true;
      window.__ekhoSelfTest = a;
      return a.play();
    })()`,
      true,
    );
    await tab.executeJavaScript(
      `(() => {
      const c = new AudioContext();
      const o = new OscillatorNode(c, { frequency: ${TAB_HZ} });
      o.connect(new GainNode(c, { gain: 0.02 })).connect(c.destination);
      o.start();
      return c.resume();
    })()`,
      true,
    );
    await sleep(700);
    const both = await record();

    // The tab bar's mute button path: main renderer -> main -> mixer.
    await main.executeJavaScript(`window.ekho.send('mixer:set-muted', ${tab.id}, true)`);
    await sleep(300);
    const tabMuted = await record();

    // The Discord path: every frame becomes an Opus packet that still carries both tones.
    const feed = createOpusFeed();
    const packets: Buffer[] = [];
    for (const f of both) {
      feed.write(f);
      for (let p: Buffer | null; (p = feed.stream.read());) packets.push(p);
    }
    feed.stream.destroy();
    const { default: OpusScript } = await import('opusscript');
    const decoder = new OpusScript(48000, 2);
    const decoded = packets.map((p) => decoder.decode(p));
    decoder.delete();
    // Nobody reading (stalled voice player): the queue stops at 10 frames (200 ms).
    const stalled = createOpusFeed();
    let queued = 0;
    for (let i = 0; i < 30; i++) if (stalled.write(both[i % both.length])) queued++;
    stalled.stream.destroy();

    const r = {
      frames: both.length,
      nonZero: both.filter((f) => f.some((b) => b !== 0)).length,
      mainTone: tone(both, MAIN_HZ),
      tabTone: tone(both, TAB_HZ),
      mutedTabTone: tone(tabMuted, TAB_HZ),
      mainToneWhileTabMuted: tone(tabMuted, MAIN_HZ),
      opusPackets: packets.length,
      opusBytes: packets.reduce((n, p) => n + p.length, 0),
      opusMainTone: tone(decoded, MAIN_HZ),
      opusTabTone: tone(decoded, TAB_HZ),
      queuedWhenStalled: queued,
    };
    const problems = [
      r.frames < 40 && `only ${r.frames} frames in 1 s`,
      r.nonZero < r.frames * 0.9 && 'mostly silent frames',
      r.mainTone < 0.02 && 'the main window tone is not in the mix',
      r.tabTone < 0.008 && 'the tab tone is not in the mix',
      r.mutedTabTone > 0.001 && 'the muted tab is still in the mix',
      r.mainToneWhileTabMuted < 0.02 && 'muting the tab silenced the main window',
      r.opusPackets !== r.frames && `${r.opusPackets} Opus packets for ${r.frames} frames`,
      (r.opusMainTone < 0.02 || r.opusTabTone < 0.008) && 'the Opus packets lost the tones',
      r.queuedWhenStalled !== 10 && `the stalled queue held ${r.queuedWhenStalled} frames instead of 10`,
    ].filter(Boolean);
    const summary = JSON.stringify(r, (_k, v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v));
    if (problems.length) throw new Error(`${problems.join('; ')} ${summary}`);

    // Input devices (test runs use Chromium's fake input, which beeps) and This Computer's device.
    await main.executeJavaScript('window.__ekhoSelfTest?.pause()');
    updateSettings({ inputs: [], localDevice: null }); // the test profile may hold inputs from earlier runs
    await sleep(500);
    const silent = peak(await record());
    await waitFor(() => audioDevices().inputs.length > 0, 'the mixer listed no input devices');
    const fake = audioDevices().inputs[0];
    const input = { deviceId: fake.id, label: fake.label, volume: 1, muted: false, local: false };
    updateSettings({ inputs: [input] });
    await waitFor(
      () => audioDevices().inputState[fake.id] === 'ok',
      `the input never opened: ${JSON.stringify(audioDevices().inputState)}`,
    );
    const withInput = peak([...(await record()), ...(await record())]);
    // "Include in This Computer output": the input reaches the local mix only when it is on (and not muted).
    const localPeak = async () => (await mixer.executeJavaScript('window.__ekhoTest.localPeak()', true)) as number;
    const localWhenOff = Math.max(await localPeak(), await localPeak());
    updateSettings({ inputs: [{ ...input, local: true }] });
    await sleep(300);
    const localWhenOn = Math.max(await localPeak(), await localPeak());
    updateSettings({ inputs: [{ ...input, local: true, muted: true }] });
    await sleep(300);
    const inputMuted = peak([...(await record()), ...(await record())]);
    const localWhenMuted = Math.max(await localPeak(), await localPeak());
    const out = audioDevices().outputs[0];
    let sinkId = '';
    if (out) {
      updateSettings({ localDevice: out });
      const sink = () => mixer.executeJavaScript('document.querySelector("audio").sinkId') as Promise<string>;
      for (const end = Date.now() + 5000; (sinkId = await sink()) !== out.id && Date.now() < end;) await sleep(100);
    }
    const inputs = {
      outputs: audioDevices().outputs.length,
      silent,
      withInput,
      inputMuted,
      localWhenOff,
      localWhenOn,
      localWhenMuted,
      sinkSet: !out || sinkId === out.id,
    };
    const inputProblems = [
      silent > 0.001 && 'the mix was not silent before the input was added',
      withInput < 0.01 && 'the input is not in the mix',
      inputMuted > 0.001 && 'the muted input is still in the mix',
      localWhenOff > 0.001 && 'the input plays on This Computer with "Include in This Computer output" off',
      localWhenOn < 0.01 && '"Include in This Computer output" is on but the input is not in the local mix',
      localWhenMuted > 0.001 && 'the muted input still plays on This Computer',
      !inputs.sinkSet && `This Computer did not move to the chosen device (sinkId "${sinkId}")`,
    ].filter(Boolean);
    const inputSummary = JSON.stringify(inputs, (_k, v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v));
    if (inputProblems.length) throw new Error(`${inputProblems.join('; ')} ${inputSummary}`);

    // Discord dependencies as loaded by Electron's main process: Opus, encryption, DAVE.
    const voice = await import('@discordjs/voice');
    const davey = await import('@snazzah/davey');
    const session = new davey.DAVESession(davey.DAVE_PROTOCOL_VERSION, '158049329150427136', '927310423890473011');
    const keyPackage = session.getSerializedKeyPackage().length;
    const report = voice.generateDependencyReport();
    console.log(report);
    if (
      !/opusscript: \d|@discordjs\/opus: \d/.test(report) ||
      !/aes-256-gcm: yes/.test(report) ||
      davey.DAVE_PROTOCOL_VERSION < 1 ||
      !keyPackage
    ) {
      throw new Error(`Discord voice dependencies incomplete (DAVE v${davey.DAVE_PROTOCOL_VERSION}, key package ${keyPackage} bytes)`);
    }
    return `${summary} inputs=${inputSummary} dave=v${davey.DAVE_PROTOCOL_VERSION} keyPackage=${keyPackage}B`;
  } finally {
    unsubscribe();
    await main.executeJavaScript('window.__ekhoSelfTest?.pause()').catch(() => undefined);
    tabEvents.emit('closed', tab.id);
    tab.close();
    main.setAudioMuted(false);
    updateSettings({ outputs: outputsBefore, inputs: [], localDevice: null });
    await sleep(300); // let the renderer show the restored outputs before a screenshot
  }
}

/** Runs the audio self-test when EKHO_SELFTEST_AUDIO=1. Returns the failure message, or null (passed / not enabled). */
export async function selfTestAudio(win: BrowserWindow): Promise<string | null> {
  if (process.env['EKHO_SELFTEST_AUDIO'] !== '1') return null;
  try {
    console.log(`AUDIO SELFTEST PASS ${await run(win)}`);
    return null;
  } catch (err) {
    const message = `AUDIO SELFTEST FAIL ${(err as Error).message}`;
    console.log(message);
    return message;
  }
}
