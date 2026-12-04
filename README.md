# Echo (working title)

Desktop app for tabletop audio. Organize the audio files in a **library folder** into **playlists**,
**soundboards** and **crates**, play web audio in built-in **browser tabs**, mix in **audio inputs** (a microphone,
or another app through a virtual audio cable), and stream the whole mix into a **Discord voice channel** through
your own bot.

- **Playlists**: an ordered list; one track at a time (shuffle, loop).
- **Soundboards**: a grid of sounds you trigger and layer (per-sound loop and volume).
- **Crates**: a table of tracks you pick and then find again during a session: search, per-category filters,
  sortable columns, favorites and pins (a strip of tracks queued up in advance). One track at a time, with a
  per-track loop. Categories (user-defined, global per track) are used here.

Playlists and crates share one **music deck**: starting a crate track stops the playlist and vice versa, and the
bottom player bar shows whichever is playing. Soundboard sounds layer on top of either.

Inspired by [Kenku FM](https://github.com/owlbear-rodeo/kenku-fm) (GPL-3.0). Kenku is a behavior/UX reference only: no Kenku code is copied or translated into Echo. Echo is released under the same license as a nod to the project that inspired it.

## Install

Download `Echo Setup <version>.exe` from [Releases](https://github.com/rhiterfeather/echo/releases) (Windows).
The installer is not code-signed yet, so Windows SmartScreen will warn about it: click **More info → Run anyway**.

## Streaming responsibly

Echo streams through **your own** Discord bot, so you are responsible for what it plays. Streaming music you
don't have the rights to (including audio from sites like YouTube) into Discord may break those sites' terms of
service, Discord's terms, or copyright law.

## Running

```bash
npm install
npm start          # dev: ng serve + Electron (main-process code rebuilt on change, Electron restarts)
npm run build      # production renderer (dist/echo) + main-process bundles (dist-electron)
npm run app        # run the production build
npm run dist       # production build + Windows installer in release/
npm run check      # typecheck (main + renderer), formatting (Prettier) and the *.check.ts tests
npm run format     # Prettier (.prettierrc: 140 columns) over src, electron, shared, scripts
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
  ipc.ts             handle/listen/emit: the renderer IPC, typed by shared/ipc.ts (the channel contract)
  settings.ts        machine settings: %APPDATA%/Echo/settings.json (library path, encrypted bot token, outputs, tabs)
  store.ts           <library>/.echo/library.json  (EchoData, see shared/data.ts; atomic write + .bak)
                     <library>/.echo/art/  tile images (written via IPC, unused ones swept on load)
  media-protocol.ts  echo-media://library/<path>  -> streams library files (Range support), library-root only
                     echo-media://art/<uuid>.webp -> tile images
  library.ts         scan + recursive watch of the library folder, file ops (mkdir/move/rename/trash/open)
  tabs.ts            browser tabs: one WebContentsView per tab, separate session, ad blocking
  audio/             hidden mixer window + PCM -> Opus encoder
  discord.ts         discord.js bot, voice connections, one shared AudioPlayer

Renderer (src/, Angular 22: standalone, zoneless, signals)
  All UI. Playlists, soundboards and crates play with plain HTMLAudioElements using echo-media:// URLs.
  PlaylistPlayer and CratePlayer extend DeckPlayer (player/music-deck.ts): each owns one element and takes
  the music deck when it starts a track. SoundboardPlayer creates one element per playing sound.
  core/echo.ts calls main through the preload bridge, typed by the same shared/ipc.ts.

Mixer (hidden BrowserWindow, electron/audio/)
  Tab-captures the main window and every browser tab (webContents.getMediaSourceId + getUserMedia
  chromeMediaSource 'tab') and opens the audio input devices in the settings (getUserMedia deviceId, voice
  processing off; e.g. a virtual cable carrying another app), mixes them with Web Audio, then:
    -> plays the mix locally         ("This Computer" output, on the chosen device via setSinkId)
    -> AudioWorklet -> 48 kHz stereo s16le PCM frames -> IPC -> main -> Opus -> @discordjs/voice
  Inputs always reach Discord and reach This Computer only when their "Include in This Computer output" is on. The mixer
  lists the devices (ids are per origin, so only its own work there) and main relays them to the renderer.
```

Captured WebContents no longer play to the speakers directly; everything you hear locally comes out of
the mixer. That is what lets one mix go to Discord and/or the local machine.

### Data

| What | Where |
| --- | --- |
| Playlists, soundboards, crates (with their favorites and pins), categories, tags | `<library>/.echo/library.json` (travels with the library) |
| Tile images of playlists, soundboards and crates | `<library>/.echo/art/` (travels with the library) |
| Library path, bot token (OS-encrypted via `safeStorage`), outputs, audio inputs and This Computer's device, ad-block, open tabs, sidebar order | `%APPDATA%/Echo/settings.json` |
| A crate's search, filters and sort | memory only, per crate, while the app runs |

The model is in `shared/data.ts`. Category values live on the track (`TrackMeta.values`), so a track shows the
same values in every crate; loop, favorite and pins are per crate (`CrateTrack`, `Crate.pins`), and so is which
categories a crate shows as table columns and filters (`Crate.columns`, none by default). A crate's loop-all switch
(`Crate.loopAll`, off by default) sets every track's loop and is the loop value of tracks added later. A path appears
at most once per soundboard and per crate. Until the first public release the format changes freely: no
migrations or defaults for fields older files lack.

All track paths are library-relative and `/`-separated. Moves made inside Echo update references
directly (`movePaths` in `shared/data.ts`: playlists, soundboards, crates and their pins); moves/renames made
outside Echo are re-linked by file id (`TrackMeta.ino`). Missing files stay referenced (shown as missing) so
nothing is lost if they come back.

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
| Soundboards | (none) | `src/app/soundboards/` |
| Crates + categories | (none) | `src/app/crates/`, `src/app/categories/` |
| Browser | `electron/tabs.ts`, `shared/tabs.ts` | `src/app/browser/` |
| Audio + Discord | `electron/audio/`, `electron/discord.ts`, `shared/discord.ts`, `shared/audio.ts` | `src/app/discord/` |

## Conventions

- Angular: standalone components, `inject()`, signals for all state (the app is zoneless), `@if/@for`
  control flow, `input()/output()`. File names without `.component` suffix (`library-page.ts` -> `LibraryPage`),
  selector prefix `echo-`.
- Styling: use the tokens and primitives in `src/styles.scss` (`--bg-*`, `--text*`, `--yellow`, `--green`,
  `--red`, `--select`, `.btn`,
  `.icon-btn`, `.card`, `.tile`, `.chip`, `.slider`, `.input`...). Icons: Material Symbols Rounded via `<span class="icon">play_arrow</span>`.
- Shared helpers: `DataStore` (library data + common mutations), `SettingsStore`, `DialogService`
  (prompt/confirm), `NotifyService` (toasts), `mediaUrl(path)`, `trackName(path)`, `echoReorder`
  (drag-to-reorder within a list).
- Pure logic with branches gets one runnable `*.check.ts` next to it (`node path/to/x.check.ts`).

## License

Copyright (C) 2026 rhiterfeather

Echo is free software: you can redistribute it and/or modify it under the terms of the
[GNU General Public License](LICENSE) as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the license for details.
