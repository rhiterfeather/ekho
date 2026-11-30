import { Component, computed, inject } from '@angular/core';
import { SettingsStore } from './core/settings-store';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NotifyService } from './core/notify';
import { Bookmarks } from './browser/bookmarks';
import { BrowserHost } from './browser/browser-host';
import { BrowserTabs } from './browser/browser-tabs';
import { TabBar } from './browser/tab-bar';
import { OutputList } from './discord/output-list';
import { PlayerBar } from './player/player-bar';

@Component({
  selector: 'echo-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TabBar, BrowserHost, Bookmarks, OutputList, PlayerBar],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly tabs = inject(BrowserTabs);
  protected readonly notify = inject(NotifyService);
  private readonly settings = inject(SettingsStore);
  private static readonly NAV = [
    { path: '/library', label: 'Library', icon: 'library_music' },
    { path: '/playlists', label: 'Playlists', icon: 'queue_music' },
    { path: '/soundboards', label: 'Soundboards', icon: 'grid_view' },
    { path: '/crates', label: 'Crates', icon: 'inventory_2' },
  ];
  /** Saved order first; anything unsaved keeps its default position after. */
  protected readonly nav = computed(() => {
    const order = this.settings.settings()?.navOrder ?? [];
    const rank = (p: string) => { const i = order.indexOf(p); return i < 0 ? order.length : i; };
    return [...App.NAV].sort((a, b) => rank(a.path) - rank(b.path));
  });
  private dragging: string | null = null;

  protected dragStart(path: string): void { this.dragging = path; }

  protected drop(target: string): void {
    const from = this.dragging;
    this.dragging = null;
    if (!from || from === target) return;
    const paths = this.nav().map((n) => n.path);
    paths.splice(paths.indexOf(from), 1);
    paths.splice(paths.indexOf(target), 0, from);
    void this.settings.set({ navOrder: paths });
  }
}
