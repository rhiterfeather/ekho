import { moveItemInArray } from '@angular/cdk/drag-drop';
import { Component, computed, inject } from '@angular/core';
import { KeyClick } from './core/key-click';
import { Reorder, savedOrder } from './core/reorder';
import { SettingsStore } from './core/settings-store';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { leaveSettings } from './core/leave-settings';
import { NotifyService } from './core/notify';
import { UpdateService } from './core/updates';
import { Bookmarks } from './browser/bookmarks';
import { BrowserHost } from './browser/browser-host';
import { BrowserTabs } from './browser/browser-tabs';
import { TabBar } from './browser/tab-bar';
import { InputList } from './discord/input-list';
import { OutputList } from './discord/output-list';
import { PlayerBar } from './player/player-bar';

@Component({
  selector: 'ekho-root',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TabBar,
    BrowserHost,
    Bookmarks,
    InputList,
    OutputList,
    PlayerBar,
    Reorder,
    KeyClick,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly tabs = inject(BrowserTabs);
  protected readonly notify = inject(NotifyService);
  protected readonly updates = inject(UpdateService);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  protected readonly onSettings = computed(() => !!this.router.lastSuccessfulNavigation()?.finalUrl?.toString().startsWith('/settings'));

  private static readonly NAV = [
    { path: '/library', label: 'Library', icon: 'library_music' },
    { path: '/playlists', label: 'Playlists', icon: 'queue_music' },
    { path: '/soundboards', label: 'Soundboards', icon: 'grid_view' },
    { path: '/crates', label: 'Crates', icon: 'inventory_2' },
  ];
  protected readonly hasInputs = computed(() => !!this.settings.settings()?.inputs.length);
  protected readonly nav = computed(() => savedOrder(App.NAV, this.settings.settings()?.navOrder ?? [], (n) => n.path));
  protected move(from: string, to: string): void {
    const paths = this.nav().map((n) => n.path);
    moveItemInArray(paths, paths.indexOf(from), paths.indexOf(to));
    void this.settings.set({ navOrder: paths });
  }
  /** The gear opens Settings; clicked while Settings is showing, it goes back. */
  protected toggleSettings(): void {
    const showing = this.onSettings() && this.tabs.activeTab() === null;
    this.tabs.showHome();
    if (showing) leaveSettings(this.router);
    else void this.router.navigateByUrl('/settings');
  }
}
