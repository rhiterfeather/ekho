# Echo (working title)

Desktop app for tabletop audio. Organize the audio files in a **library folder** into **playlists** and
**soundboards**, play web audio in built-in **browser tabs**, and stream the whole mix into a **Discord
voice channel** through your own bot.

Inspired by [Kenku FM](https://github.com/owlbear-rodeo/kenku-fm) (GPL-3.0). Kenku is a behavior/UX
reference only: no Kenku code is copied or translated into Echo. Echo is released under the same license as a nod to the project it learned from.

## Running

```bash
npm install
npm start          # dev: ng serve + Electron (main-process code rebuilt on change, Electron restarts)
npm run build      # production renderer (dist/echo) + main-process bundles (dist-electron)
npm run app        # run the production build
node scripts/smoke.mjs <name> [--route /playlists] [--screenshot out.png] [--hold ms] [--script test.js] [--fresh]
                   # build into .build-check/<name>/ and launch headless-ish Electron against a generated
                   # test library; exits 0 when the window loads with no renderer errors.
                   # --script runs a JS file in the renderer (drive the UI, assert, return a result).
                   # In Git Bash write routes without the leading slash (--route playlists/<id>).
```

## Architecture

```
Main process (electron/, Node)
  main.ts            window, lifecycle, registers every module below
  settings.ts        machine settings: %APPDATA%/Echo/settings.json (library path, encrypted bot token, outputs, tabs)
  store.ts           <library>/.echo/library.json  (EchoData, see shared/data.ts; atomic write + .bak)
  media-protocol.ts  echo-media://library/<path>  -> streams library files (Range support), library-root only
  library.ts         scan + recursive watch of the library folder, file ops (mkdir/move/rename/trash/open)
  tabs.ts            browser tabs: one WebContentsView per tab, separate session, ad blocking
  audio/             hidden mixer window + PCM -> Opus encoder
  discord.ts         discord.js bot, voice connections, one shared AudioPlayer

Renderer (src/, Angular 22: standalone, zoneless, signals)
  All UI. Playlists and soundboards play with plain HTMLAudioElements using echo-media:// URLs.

Mixer (hidden BrowserWindow, electron/audio/)
  Tab-captures the main window and every browser tab (webContents.getMediaSourceId + getUserMedia
  chromeMediaSource 'tab'), mixes them with Web Audio (per-source gain = tab mute), then:
    -> plays the mix locally         ("This Computer" output)
    -> AudioWorklet -> 48 kHz stereo s16le PCM frames -> IPC -> main -> Opus -> @discordjs/voice
```

Captured WebContents no longer play to the speakers directly; everything you hear locally comes out of
the mixer. That is what lets one mix go to Discord and/or the local machine.

### Data

| What | Where |
| --- | --- |
| Playlists, soundboards, categories, tags | `<library>/.echo/library.json` (travels with the library) |
| Library path, bot token (OS-encrypted via `safeStorage`), outputs, ad-block, open tabs | `%APPDATA%/Echo/settings.json` |

All track paths are library-relative and `/`-separated. Moves made inside Echo update references
directly; moves/renames made outside Echo are re-linked by file id (`TrackMeta.ino`). Missing files stay
referenced (shown as missing) so nothing is lost if they come back.

### IPC

One generic preload exposes `window.echo`:

```ts
echo.invoke(channel, ...args): Promise<T>   // ipcMain.handle
echo.send(channel, ...args): void           // ipcMain.on
echo.on(channel, listener): () => void      // main -> renderer events; returns unsubscribe
echo.platform: string
```

Channels are `<feature>:<action>` and must start with an allowlisted prefix:
`app:` `settings:` `store:` `library:` `tabs:` `mixer:` `discord:`.
Feature-specific payload types live in `shared/<feature>.ts`.

## Code ownership

| Area | Main process | Renderer |
| --- | --- | --- |
| Core / shell | `electron/main.ts` `preload.ts` `settings.ts` `store.ts` `media-protocol.ts`, `scripts/` | `src/app/app.*`, `src/app/core/`, `src/app/welcome/`, `src/app/settings/`, `src/styles.scss` |
| Library | `electron/library.ts` | `src/app/library/` |
| Playlists + central player | (none) | `src/app/playlists/`, `src/app/player/` |
| Soundboards + categories | (none) | `src/app/soundboards/`, `src/app/categories/` |
| Browser | `electron/tabs.ts`, `shared/tabs.ts` | `src/app/browser/` |
| Audio + Discord | `electron/audio/`, `electron/discord.ts`, `shared/discord.ts` | `src/app/discord/` |

## Conventions

- Angular: standalone components, `inject()`, signals for all state (the app is zoneless), `@if/@for`
  control flow, `input()/output()`. File names without `.component` suffix (`library-page.ts` -> `LibraryPage`),
  selector prefix `echo-`.
- Styling: use the tokens and primitives in `src/styles.scss` (`--bg-*`, `--text*`, `--neon-*`, `.btn`,
  `.icon-btn`, `.card`, `.chip`, `.slider`, `.input`...). Icons: Material Symbols Rounded via `<span class="icon">play_arrow</span>`.
- Shared helpers: `DataStore` (library data + common mutations), `SettingsStore`, `DialogService`
  (prompt/confirm), `NotifyService` (toasts), `mediaUrl(path)`, `trackName(path)`.
- Pure logic with branches gets one runnable `*.check.ts` next to it (`node path/to/x.check.ts`).

## License

[GPL-3.0-or-later](LICENSE).
