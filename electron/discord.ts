import { app, safeStorage, type BrowserWindow } from 'electron';
import type { AudioPlayer, VoiceConnection, VoiceConnectionState } from '@discordjs/voice';
import type { Client, Guild, VoiceChannel } from 'discord.js';
import { discordOrder, LOCAL_OUTPUT, selectOutput, type DiscordGuild, type DiscordState, type DiscordStatus } from '../shared/discord.ts';
import { onPcm } from './audio/mixer.ts';
import { createOpusFeed, type OpusFeed } from './audio/opus.ts';
import { emit, handle } from './ipc.ts';
import { notify } from './notify.ts';
import { getSettings, getStoredValue, setStoredValue, settingsEvents, updateSettings } from './settings.ts';

// The user's Discord bot: login, the voice channels of its servers, and one voice connection per selected
// channel, all subscribed to one shared AudioPlayer that plays the mixer's PCM as Opus.
// The token is stored encrypted (safeStorage) under the main-only settings key 'discordToken' and never
// logged or sent to the renderer.

type DiscordJs = typeof import('discord.js');
type VoiceLib = typeof import('@discordjs/voice');

const TOKEN_KEY = 'discordToken';
const LOGIN_TIMEOUT_MS = 15_000;
const JOIN_TIMEOUT_MS = 20_000;
const RECOVER_MS = 5_000;
/** Test hook: a fake connected bot with three servers (sidebar screenshots, output clicks). */
const fake = process.env['EKHO_FAKE_DISCORD'] === '1';

interface Voice {
  channelId: string;
  name: string;
  connection: VoiceConnection;
  ready: boolean;
}

let win: BrowserWindow;
// Loaded on first connect: keeps startup light, and a broken install can't take the app down.
let djs: DiscordJs;
let voice: VoiceLib;
/** The ready client, and the one still logging in. */
let client: Client | null = null;
let pending: Client | null = null;
/** Bumped by every connect/disconnect: async work of an older one is dropped. */
let attempt = 0;
let status: DiscordStatus = 'disconnected';
let error: string | undefined;
/** Guild id -> the bot's voice connection there (one channel per guild). */
const voices = new Map<string, Voice>();
/** Selected channels that could not be joined or were lost: channel id -> message. */
const failed = new Map<string, string>();
let player: AudioPlayer | null = null;
let feed: OpusFeed | null = null;
let stopPcm: (() => void) | null = null;

// --- State ---------------------------------------------------------------------------------------------

function guilds(): DiscordGuild[] {
  if (fake) return FAKE_GUILDS;
  if (!client) return [];
  return [...client.guilds.cache.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((g) => ({ id: g.id, name: g.name, icon: g.iconURL({ size: 64, extension: 'png' }), voiceChannels: voiceChannels(g) }));
}

// ponytail: plain voice channels only; a bot joins stage channels as a muted listener, so they are not offered.
function voiceChannels(g: Guild): DiscordGuild['voiceChannels'] {
  const list = [...g.channels.cache.values()].filter((c): c is VoiceChannel => c.type === djs.ChannelType.GuildVoice);
  const sortable = list.map((c) => ({
    id: c.id,
    name: c.name,
    position: c.rawPosition,
    parent: c.parent && { id: c.parent.id, position: c.parent.rawPosition },
  }));
  return discordOrder(sortable).map(({ id, name }) => ({ id, name }));
}

function state(): DiscordState {
  const { outputs, multipleOutputs } = getSettings();
  const list = [...voices.values()];
  const s: DiscordState = {
    status,
    error,
    hasToken: typeof getStoredValue(TOKEN_KEY) === 'string',
    botName: status === 'connected' ? client?.user?.username : undefined,
    guilds: guilds(),
    joined: list.filter((v) => v.ready).map((v) => v.channelId),
    joining: list.filter((v) => !v.ready).map((v) => v.channelId),
    failed: Object.fromEntries(failed),
    outputs,
    multipleOutputs,
  };
  return fake ? fakeState(s) : s;
}

function push(): void {
  if (!win.isDestroyed()) emit(win.webContents, 'discord:state', state());
}

function setStatus(next: DiscordStatus, message?: string): void {
  status = next;
  error = message;
  push();
}

// --- Bot connection ------------------------------------------------------------------------------------

function readToken(): string | null {
  const stored = getStoredValue(TOKEN_KEY);
  if (typeof stored !== 'string') return null;
  try {
    return safeStorage.decryptString(Buffer.from(stored, 'base64'));
  } catch {
    return null;
  }
}

/** A message for the user. `token` is cut out of anything a library might echo. */
function loginError(err: unknown, token = ''): string {
  const e = (err ?? {}) as { code?: unknown; message?: string; cause?: { code?: unknown } };
  const code = e.code ?? e.cause?.code;
  if (code === 'TokenInvalid' || code === 4004)
    return 'Discord rejected the bot token. Copy it again from the Developer Portal (Bot, Reset Token).';
  if (code === 4013 || code === 4014)
    return "Discord refused the bot's intents. Ekho only needs the standard Guilds and Voice States intents.";
  if (e.message === 'timeout') return "Discord didn't answer within 15 seconds. Check your internet connection and try again.";
  if (typeof code === 'string' && /^(ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR)/.test(code)) {
    return "Can't reach Discord. Check your internet connection.";
  }
  const message = `Couldn't connect to Discord: ${e.message ?? String(err)}`;
  return token ? message.split(token).join('[token]') : message;
}

async function teardown(): Promise<void> {
  for (const guildId of [...voices.keys()]) leave(guildId);
  const old = [client, pending];
  client = pending = null;
  await Promise.all(old.map((c) => c?.destroy().catch(() => undefined)));
}

async function connect(): Promise<void> {
  if (fake) return;
  const mine = ++attempt;
  await teardown();
  const token = readToken();
  if (!token) {
    const unreadable = typeof getStoredValue(TOKEN_KEY) === 'string';
    setStatus(
      unreadable ? 'error' : 'disconnected',
      unreadable ? "The saved bot token can't be read on this computer. Paste it again." : undefined,
    );
    return;
  }
  setStatus('connecting');
  try {
    [djs, voice] = await Promise.all([import('discord.js'), import('@discordjs/voice')]);
  } catch (err) {
    console.error('discord: libraries failed to load', err);
    setStatus('error', `Discord support failed to load: ${(err as Error).message}`);
    return;
  }
  if (mine !== attempt) return;

  const c = new djs.Client({ intents: [djs.GatewayIntentBits.Guilds, djs.GatewayIntentBits.GuildVoiceStates], waitGuildTimeout: 5_000 });
  pending = c;
  c.on(djs.Events.Error, (err) => console.error(`discord: ${err.message}`));
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), LOGIN_TIMEOUT_MS);
      const done = (err?: unknown) => {
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      c.once(djs.Events.ClientReady, () => done());
      c.once(djs.Events.ShardDisconnect, (ev) => done({ code: ev.code, message: `gateway closed (${ev.code})` }));
      c.login(token).catch(done);
    });
  } catch (err) {
    if (mine !== attempt) return;
    pending = null;
    void c.destroy().catch(() => undefined);
    setStatus('error', loginError(err, token));
    notify('error', error ?? 'Discord connection failed.');
    return;
  }
  if (mine !== attempt) return;
  pending = null;
  client = c;

  const sameClient = () => client === c;
  for (const ev of [
    djs.Events.GuildCreate,
    djs.Events.GuildDelete,
    djs.Events.GuildUpdate,
    djs.Events.ChannelCreate,
    djs.Events.ChannelDelete,
    djs.Events.ChannelUpdate,
  ] as const) {
    c.on(ev, () => sameClient() && sync());
  }
  c.on(djs.Events.ShardReconnecting, () => sameClient() && setStatus('connecting'));
  c.on(djs.Events.ShardResume, () => sameClient() && setStatus('connected'));
  c.on(djs.Events.ShardReady, () => sameClient() && setStatus('connected'));
  c.on(djs.Events.ShardDisconnect, (ev) => {
    if (!sameClient()) return; // gave up for good, e.g. the token was reset
    const message = loginError({ code: ev.code, message: `the gateway closed (${ev.code})` });
    attempt++;
    void teardown().then(() => setStatus('error', message));
    notify('error', `Discord disconnected: ${message}`);
  });
  // Someone dragged the bot into another channel: follow it.
  c.on(djs.Events.VoiceStateUpdate, (_old, now) => {
    const v = voices.get(now.guild.id);
    if (!sameClient() || now.id !== c.user?.id || !v || !now.channelId || now.channelId === v.channelId) return;
    const moved = now.channelId;
    const from = v.channelId;
    v.channelId = moved;
    v.name = now.channel?.name ?? v.name;
    updateSettings({ outputs: getSettings().outputs.map((o) => (o === from ? moved : o)) });
    push();
  });

  failed.clear();
  setStatus('connected');
  sync(); // re-join the saved channels that still exist
}

async function disconnect(): Promise<void> {
  if (fake) return;
  attempt++;
  await teardown();
  setStatus('disconnected');
}

// --- Voice -----------------------------------------------------------------------------------------------

/** Makes the voice connections match the selected outputs. */
function sync(): void {
  const wanted = new Map<string, VoiceChannel>(); // guild id -> channel
  for (const id of client ? getSettings().outputs : []) {
    const ch = client?.channels.cache.get(id);
    if (ch?.type === djs.ChannelType.GuildVoice) wanted.set(ch.guild.id, ch);
  }
  for (const [guildId, v] of voices) if (wanted.get(guildId)?.id !== v.channelId) leave(guildId);
  for (const [guildId, ch] of wanted) if (!voices.has(guildId) && !failed.has(ch.id)) join(ch);
  push();
}

function canJoin(ch: VoiceChannel): boolean {
  try {
    return ch.joinable && ch.speakable;
  } catch {
    return true; // the bot's member isn't cached: let Discord decide
  }
}

function join(ch: VoiceChannel): void {
  const guildId = ch.guild.id;
  if (!canJoin(ch)) {
    fail(ch.id, `The bot needs the Connect and Speak permissions in ${ch.name}.`);
    return;
  }
  const connection = voice.joinVoiceChannel({
    channelId: ch.id,
    guildId,
    adapterCreator: ch.guild.voiceAdapterCreator,
    selfDeaf: true,
    daveEncryption: true, // DAVE end-to-end encryption (@snazzah/davey); Discord requires it for voice
  });
  const v: Voice = { channelId: ch.id, name: ch.name, connection, ready: false };
  voices.set(guildId, v);
  connection.on('error', (err) => console.error(`discord: voice error in ${ch.name}: ${err.message}`));
  connection.on('stateChange', (_old, next) => onVoiceState(guildId, v, next));
  connection.subscribe(getPlayer());
  startAudio();
  voice.entersState(connection, voice.VoiceConnectionStatus.Ready, JOIN_TIMEOUT_MS).catch(() => {
    if (voices.get(guildId) === v && !v.ready) {
      leave(guildId);
      fail(ch.id, `Couldn't join ${ch.name}: Discord didn't answer. The channel may be full, or the bot may lack permission.`);
    }
  });
}

function onVoiceState(guildId: string, v: Voice, next: VoiceConnectionState): void {
  if (voices.get(guildId) !== v) return;
  const { Ready, Disconnected, Signalling, Connecting } = voice.VoiceConnectionStatus;
  const ready = next.status === Ready;
  if (ready !== v.ready) {
    v.ready = ready;
    push();
  }
  if (next.status !== Disconnected) return;
  // Moved or a network blip reconnects within seconds; kicked or the channel deleted does not.
  Promise.race([voice.entersState(v.connection, Signalling, RECOVER_MS), voice.entersState(v.connection, Connecting, RECOVER_MS)]).catch(
    () => {
      if (voices.get(guildId) !== v) return;
      leave(guildId);
      fail(v.channelId, `Lost the voice connection to ${v.name}.`);
    },
  );
}

function leave(guildId: string): void {
  const v = voices.get(guildId);
  if (!v) return;
  voices.delete(guildId);
  if (v.connection.state.status !== voice.VoiceConnectionStatus.Destroyed) v.connection.destroy();
  if (!voices.size) stopAudio();
}

function fail(channelId: string, message: string): void {
  failed.set(channelId, message);
  notify('error', message);
  push();
}

function getPlayer(): AudioPlayer {
  if (player) return player;
  const p = voice.createAudioPlayer({ behaviors: { noSubscriber: voice.NoSubscriberBehavior.Play } });
  p.on('error', (err) => console.error(`discord: audio player error: ${err.message}`));
  // The player gives up after ~100 ms without frames (e.g. the mixer restarted): start a fresh stream.
  p.on(voice.AudioPlayerStatus.Idle, () => voices.size && startAudio());
  return (player = p);
}

/** Mixer PCM -> Opus -> the shared player. Only runs while a voice connection exists. */
function startAudio(): void {
  stopPcm ??= onPcm((pcm) => feed?.write(pcm));
  const p = getPlayer();
  if (feed && p.state.status !== voice.AudioPlayerStatus.Idle) return;
  feed?.stream.destroy(); // the idle player no longer reads it; frees the native encoder
  feed = createOpusFeed();
  p.play(voice.createAudioResource(feed.stream, { inputType: voice.StreamType.Opus }));
}

function stopAudio(): void {
  stopPcm?.();
  stopPcm = null;
  player?.stop(true);
  feed?.stream.destroy();
  feed = null;
}

// --- IPC ---------------------------------------------------------------------------------------------------

function select(id: unknown): void {
  if (typeof id !== 'string') return;
  const known = guilds();
  const guildOf = (cid: string) => known.find((g) => g.voiceChannels.some((c) => c.id === cid))?.id;
  if (id !== LOCAL_OUTPUT && !guildOf(id)) return;
  failed.delete(id); // selecting a failed channel again retries it
  const { outputs, multipleOutputs } = getSettings();
  updateSettings({ outputs: selectOutput(outputs, id, multipleOutputs, guildOf) });
  sync();
}

export function registerDiscord(w: BrowserWindow): void {
  win = w;
  handle('discord:state', () => state());
  handle('discord:set-token', async (_e, raw: unknown) => {
    const token = typeof raw === 'string' ? raw.trim().replace(/^Bot\s+/i, '') : '';
    if (!token) {
      setStoredValue(TOKEN_KEY, undefined);
      await disconnect();
      return;
    }
    if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
      throw new Error(
        "That doesn't look like a bot token. Copy it from Bot, Reset Token in the Developer Portal (not the client secret or application ID).",
      );
    }
    if (!safeStorage.isEncryptionAvailable()) throw new Error("This computer can't store the token securely, so it was not saved.");
    setStoredValue(TOKEN_KEY, safeStorage.encryptString(token).toString('base64'));
    void connect();
  });
  handle('discord:connect', () => void connect());
  handle('discord:disconnect', () => disconnect());
  handle('discord:select-output', (_e, id: unknown) => select(id));

  settingsEvents.on('changed', (next, prev) => {
    if (prev.multipleOutputs && !next.multipleOutputs && next.outputs.length > 1) {
      updateSettings({ outputs: next.outputs.slice(0, 1) }); // multiple outputs turned off: keep the first; emits 'changed' again
    } else if (next.multipleOutputs !== prev.multipleOutputs || next.outputs.join() !== prev.outputs.join()) {
      sync();
    }
  });
  // Quitting: the voice leave and the gateway close are async, and a bot that just vanishes stays in its voice
  // channel for a while. Hold the quit until they went out (at most 2 s).
  let stopping: Promise<void> | null = null;
  let held = false;
  w.on('closed', () => {
    stopping = teardown();
  });
  app.on('before-quit', (e) => {
    if (held) return; // the second quit, once the bot is gone
    held = true;
    e.preventDefault();
    void Promise.race([stopping ?? teardown(), new Promise((r) => setTimeout(r, 2000))]).then(() => app.quit());
  });

  if (fake) setStatus('connected');
  else if (typeof getStoredValue(TOKEN_KEY) === 'string') void connect();
}

// --- Test hook (EKHO_FAKE_DISCORD=1) ----------------------------------------------------------------------

const FAKE_ICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#ad507d"/><stop offset="1" stop-color="#fe8019"/></linearGradient></defs>' +
      '<rect width="64" height="64" fill="url(#g)"/><path d="M18 44 32 16l14 28z" fill="#1f1b16" opacity=".85"/></svg>',
  );
const FAKE_GUILDS: DiscordGuild[] = [
  {
    id: 'g1',
    name: 'Dungeon Delvers',
    icon: FAKE_ICON,
    voiceChannels: [
      { id: 'c11', name: 'General' },
      { id: 'c12', name: 'Tavern' },
      { id: 'c13', name: 'Battle Map' },
    ],
  },
  {
    id: 'g2',
    name: 'Friday One-Shots',
    icon: null,
    voiceChannels: [
      { id: 'c21', name: 'Session Room' },
      { id: 'c22', name: 'AFK' },
    ],
  },
  { id: 'g3', name: 'Bot Test Server', icon: null, voiceChannels: [{ id: 'c31', name: 'Voice' }] },
];

/** Selected fake channels are joined at once, except Session Room (stays joining) and Voice (fails). */
function fakeState(s: DiscordState): DiscordState {
  const selected = s.outputs.filter((o) => o !== LOCAL_OUTPUT);
  return {
    ...s,
    hasToken: true,
    botName: 'Ekho Bot',
    joined: selected.filter((id) => id !== 'c21' && id !== 'c31'),
    joining: selected.filter((id) => id === 'c21'),
    failed: selected.includes('c31') ? { c31: 'The bot needs the Connect and Speak permissions in Voice.' } : {},
  };
}
