import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { DataStore } from './core/data-store';
import { SettingsStore } from './core/settings-store';

/** Everything except welcome/settings needs a loaded library. */
const needsLibrary: CanActivateFn = () => inject(DataStore).loaded() || inject(Router).createUrlTree(['/welcome']);

export const routes: Routes = [
  // Opens on the top sidebar tab.
  { path: '', pathMatch: 'full', redirectTo: () => inject(SettingsStore).settings()?.navOrder[0] ?? '/library' },
  { path: 'welcome', loadComponent: () => import('./welcome/welcome-page').then((m) => m.WelcomePage) },
  { path: 'settings', loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage) },
  {
    path: '',
    canActivateChild: [needsLibrary],
    children: [
      { path: 'library', loadComponent: () => import('./library/library-page').then((m) => m.LibraryPage) },
      { path: 'playlists', loadComponent: () => import('./playlists/playlists-page').then((m) => m.PlaylistsPage) },
      { path: 'playlists/:id', loadComponent: () => import('./playlists/playlist-page').then((m) => m.PlaylistPage) },
      { path: 'soundboards', loadComponent: () => import('./soundboards/soundboards-page').then((m) => m.SoundboardsPage) },
      { path: 'soundboards/:id', loadComponent: () => import('./soundboards/soundboard-page').then((m) => m.SoundboardPage) },
      { path: 'crates', loadComponent: () => import('./crates/crates-page').then((m) => m.CratesPage) },
      { path: 'crates/:id', loadComponent: () => import('./crates/crate-page').then((m) => m.CratePage) },
      {
        path: 'crates/:id/tracks/:trackId',
        loadComponent: () => import('./crates/crate-track-page').then((m) => m.CrateTrackPage),
        canDeactivate: [(page: { canLeave?: () => Promise<boolean> }) => page.canLeave?.() ?? true],
      },
      { path: 'categories', loadComponent: () => import('./categories/categories-page').then((m) => m.CategoriesPage) },
    ],
  },
  { path: '**', redirectTo: 'library' },
];
