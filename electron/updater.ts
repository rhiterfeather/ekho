// Auto-updates from GitHub Releases (electron-updater, configured by package.json build.publish). Installed builds only.
// An update downloads in the background and installs when Ekho quits, never mid-session; Settings offers a restart.
import { app, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { emit, handle } from './ipc.ts';
import { notify } from './notify.ts';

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
    notify('info', `Ekho ${ready} is ready. It installs when you quit Ekho, or restart now from Settings.`);
  });
  // Offline, GitHub unreachable, no release yet: try again next launch, nothing for the user to do.
  autoUpdater.on('error', (err) => console.error('[updater]', err.message));
  // ponytail: checks once per launch; add an interval if sessions start running for days.
  autoUpdater.checkForUpdates().catch(() => {});
}
