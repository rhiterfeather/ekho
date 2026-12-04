import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { DataStore } from './core/data-store';
import { ipcErrorMessage } from './core/ekho';
import { NotifyService } from './core/notify';
import { LibraryStore } from './library/library-store';
import { SettingsStore } from './core/settings-store';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    provideAppInitializer(async () => {
      const settings = inject(SettingsStore);
      const data = inject(DataStore);
      const library = inject(LibraryStore);
      const notify = inject(NotifyService);
      // Startup must finish either way: a blank window is worse than the welcome page plus a toast.
      await settings.load().catch((err) => notify.error(`Could not read the settings: ${ipcErrorMessage(err)}`));
      if (settings.settings()?.libraryPath) {
        // A missing folder leaves DataStore.loadError set; the route guard then shows the welcome page.
        await data.load().catch(() => undefined);
      }
      library.start();
    }),
  ],
};
