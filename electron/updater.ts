// Auto-updates from GitHub Releases (electron-updater, configured by package.json build.publish). Installed builds only,
// and only while the autoUpdate setting is on: an update downloads in the background and installs when Ekho quits, never
// mid-session; Settings offers a restart. Off, Ekho never contacts GitHub.
import { app, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { AppSettings } from '../shared/settings.ts';
import { emit, handle } from './ipc.ts';
import { notify } from './notify.ts';
import { getSettings, settingsEvents } from './settings.ts';

/** Version of the downloaded update waiting to install. */
let ready: string | null = null;

export function registerUpdater(win: BrowserWindow): void {
  handle('app:update', () => ready);
  handle('app:install-update', () => {
    if (ready) autoUpdater.quitAndInstall(true, true); // silent install, then start Ekho again
  });
  if (!app.isPackaged) return; // npm start and test runs have nothing to update

  autoUpdater.on('update-downloaded', (info) => {
    ready = info.version;
    emit(win.webContents, 'app:update-ready', ready);
    // Turned off while it downloaded: it no longer installs on quit, only through Restart now.
    notify(
      'info',
      getSettings().autoUpdate
        ? `Ekho ${ready} is ready. It will install when you quit, or you can restart now from Settings.`
        : `Ekho ${ready} is ready. Restart from Settings to install it.`,
    );
  });
  // Offline, GitHub unreachable, no release yet: try again next launch, nothing for the user to do.
  autoUpdater.on('error', (err) => console.error('[updater]', err.message));

  // ponytail: checks once per launch (and when the setting is turned on); add an interval if sessions run for days.
  const check = () => void autoUpdater.checkForUpdates().catch(() => {});
  autoUpdater.autoInstallOnAppQuit = getSettings().autoUpdate;
  if (getSettings().autoUpdate) check();
  settingsEvents.on('changed', (next: AppSettings, prev: AppSettings) => {
    if (next.autoUpdate === prev.autoUpdate) return;
    // Turned off: an update already downloaded installs only through Settings' Restart now, not on quit.
    autoUpdater.autoInstallOnAppQuit = next.autoUpdate;
    if (next.autoUpdate) check();
  });
}
