<p align="center">
  <img src="public/ekho-icon.png" alt="Ekho logo" width="112" height="112" />
</p>

<h1 align="center">Ekho</h1>

<p align="center">A desktop audio app for tabletop RPGs. Play music, sound effects and web audio from one place, through your speakers, into a Discord voice channel, or both.</p>

<p align="center">
  <a href="https://github.com/rhiterfeather/ekho/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp; Free &nbsp;·&nbsp; Open source (GPL-3.0)
</p>

![The playlists page with one playlist playing, two ambience sounds layered on top, and the mix streaming to Discord](docs/screenshots/hero.png)

## Features

### Library

- Point Ekho at a folder of your own audio files: MP3, WAV, OGG, Opus, FLAC, M4A, AAC and WebM.
- Browse and manage your files from inside Ekho.
- Change files outside Ekho too; your library stays up to date.
- Move or sync the library folder to another computer, and your playlists, soundboards and crates come with it.

![The library as a folder tree](docs/screenshots/library.png)

### Playlists

- Play tracks in order, with shuffle and loop.
- Drag tracks to reorder them.

![A playlist playing its third track](docs/screenshots/playlist.png)

### Soundboards

- Lay out sounds in a grid and play any of them with one click, as many at once as you like.
- Set each sound's volume and loop.
- Search to find a sound fast.

![A soundboard with three sounds playing at once](docs/screenshots/soundboard.png)

### Crates

A crate is a searchable table of tracks, for finding the right music mid-session.

- Describe tracks with your own **categories** (free text, single select, multi select or tags, each with its own color). Set a value once and it shows in every crate the track is in.
- Search, filter by category, sort by any column, and choose which columns to show.
- Mark favorites, loop single tracks or the whole crate, and **pin** the tracks you'll need next to a strip at the top.

![A crate filtered to high-intensity tracks, with category columns, favorites and pinned tracks](docs/screenshots/crate.png)

### Playlists, soundboards and crates

- Give each one a cover image (any image, framed how you like) and drag them into the order you want.
- Play music from a playlist or a crate (starting one stops the other), with soundboard sounds on top of either.
- Set music and sound volume separately.

### Browser tabs

- Open browser tabs inside Ekho and mix their audio in: ambience sites, music players, any web page.
- Bookmark sites in the sidebar, and pick up where you left off: your tabs reopen when you restart.

![A browser tab playing a sound from Freesound](docs/screenshots/browser.png)

### Audio inputs

- Mix in a microphone, or another app's audio through a virtual audio cable (for example [VB-Cable](https://vb-audio.com/Cable/)).
- Set each input's volume, and choose whether it also plays on your own speakers.

### Outputs

- **This Computer:** play the mix on any output device. Pick a virtual audio cable to use Ekho as a microphone in OBS, Zoom or your virtual tabletop's voice chat.
- **Discord:** stream the mix into a voice channel through your own Discord bot, in several servers at once. Settings walks you through creating the bot, and you can give it the Ekho avatar.

## Install

Download `Ekho-Setup-<version>.exe` from [Releases](https://github.com/rhiterfeather/ekho/releases/latest) and run it. Ekho runs on Windows.

The installer isn't code-signed yet, so Windows SmartScreen will warn you about it: click **More info → Run anyway**.

On first launch, pick your library folder to use playlists, soundboards and crates; browser tabs and Discord streaming work without one. To stream to Discord, open **Settings → Discord** and follow the steps.

Ekho updates itself: new versions download in the background and install the next time you quit Ekho, or right away from **Settings**. You can turn automatic updates off in **Settings → Updates**.

## Streaming responsibly

Ekho streams through your own Discord bot, so you're responsible for what it plays. Streaming music you don't have the rights to (including audio from sites like YouTube) may break those sites' terms, Discord's terms, or copyright law.

## Building from source

Requires Node.js 24 (or 22.22+).

```bash
npm install
npm start       # run in development
npm run dist    # build the Windows installer into release/
```

## AI use

Ekho was built with AI coding tools.

## Credits and license

Inspired by [Kenku FM](https://github.com/owlbear-rodeo/kenku-fm), and released under the same license as a nod to it. No Kenku code is used in Ekho.

Copyright (C) 2026 rhiterfeather. Ekho is free software: you can redistribute it and/or modify it under the terms of the [GNU General Public License](LICENSE) as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the license for details.
