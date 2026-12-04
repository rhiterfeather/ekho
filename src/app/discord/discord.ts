import { Injectable } from '@angular/core';
import type { DiscordState } from '../../../shared/discord';
import { echo, mainState } from '../core/echo';

const INITIAL: DiscordState = {
  status: 'disconnected', hasToken: false, guilds: [], joined: [], joining: [], failed: {}, outputs: [], multipleOutputs: false,
};

/** The Discord bot and the selected outputs, as the main process reports them (`discord:state`). */
@Injectable({ providedIn: 'root' })
export class DiscordService {
  readonly state = mainState<DiscordState>('discord:state', 'discord:state', INITIAL);

  /** Saves the token (encrypted, in main) and connects; '' removes it. Rejects with a readable message for a malformed token. */
  setToken(token: string): Promise<void> {
    return echo.invoke('discord:set-token', token);
  }

  connect(): void {
    void echo.invoke('discord:connect').catch(() => undefined);
  }

  disconnect(): void {
    void echo.invoke('discord:disconnect').catch(() => undefined);
  }

  /** Clicks an output ('local' or a voice channel id); main applies the single/multiple outputs rules. */
  selectOutput(id: string): void {
    void echo.invoke('discord:select-output', id).catch(() => undefined);
  }
}
