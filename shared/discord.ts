// Discord output state (main -> renderer: `discord:state` event and invoke) and the output rules main applies.
// Types and pure helpers only (no electron, node or angular imports).

export type DiscordStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface DiscordVoiceChannel {
  id: string;
  name: string;
}

export interface DiscordGuild {
  id: string;
  name: string;
  /** Icon URL (Discord CDN), null when the server has none. */
  icon: string | null;
  /** In Discord's sidebar order. */
  voiceChannels: DiscordVoiceChannel[];
}

export interface DiscordState {
  status: DiscordStatus;
  /** Why the bot is not connected (status 'error'). */
  error?: string;
  /** A bot token is saved. The token itself never leaves the main process. */
  hasToken: boolean;
  /** The bot's name while connected. */
  botName?: string;
  /** Invite link for the bot with the bot scope and the Connect + Speak permissions (while connected). */
  inviteUrl?: string;
  /** The bot's servers, by name. */
  guilds: DiscordGuild[];
  /** Voice channel ids the bot is connected to (streaming the mix). */
  joined: string[];
  /** Voice channel ids the bot is connecting to. */
  joining: string[];
  /** Selected voice channels the bot could not join or lost: channel id -> message. Selecting the channel again retries. */
  failed: Record<string, string>;
  /** Selected outputs: LOCAL_OUTPUT and voice channel ids (= settings.outputs). */
  outputs: string[];
  /** = settings.multipleOutputs */
  multipleOutputs: boolean;
}

/** Output id of "This Computer". */
export const LOCAL_OUTPUT = 'local';

/**
 * The selected outputs after clicking output `id` (Kenku's rules).
 * Single mode: the clicked output becomes the only one (clicking the selected one changes nothing).
 * Multiple mode: clicking toggles; selecting a channel replaces the selected channel of the same guild
 * (a bot is in at most one voice channel per guild). `guildOf` maps a voice channel id to its guild id.
 */
export function selectOutput(outputs: readonly string[], id: string, multiple: boolean, guildOf: (id: string) => string | undefined): string[] {
  if (!multiple) return [id];
  if (outputs.includes(id)) return outputs.filter((o) => o !== id);
  const guild = guildOf(id);
  return [...outputs.filter((o) => guild === undefined || guildOf(o) !== guild), id];
}

/** The selected outputs after switching the mode: turning multiple outputs off keeps only the first one. */
export function outputsForMode(outputs: readonly string[], multiple: boolean): string[] {
  return multiple ? [...outputs] : outputs.slice(0, 1);
}

export interface SortableChannel {
  id: string;
  /** Discord's raw position. */
  position: number;
  /** The category the channel is in. */
  parent: { id: string; position: number } | null;
}

/** Discord's sidebar order: channels outside categories first, then by category; within each, by position, then id. */
export function discordOrder<T extends SortableChannel>(channels: readonly T[]): T[] {
  const byId = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); // snowflakes
  const group = (c: T) => c.parent ?? { id: '', position: -1 };
  return [...channels].sort((a, b) => {
    const ga = group(a);
    const gb = group(b);
    return ga.position - gb.position || byId(ga.id, gb.id) || a.position - b.position || byId(a.id, b.id);
  });
}
