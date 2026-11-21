import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NotifyService } from './core/notify';
import { BrowserHost } from './browser/browser-host';
import { BrowserTabs } from './browser/browser-tabs';
import { TabBar } from './browser/tab-bar';
import { OutputList } from './discord/output-list';
import { PlayerBar } from './player/player-bar';

@Component({
  selector: 'echo-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TabBar, BrowserHost, OutputList, PlayerBar],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly tabs = inject(BrowserTabs);
  protected readonly notify = inject(NotifyService);
  protected readonly router = inject(Router);
  protected readonly nav = [
    { path: '/library', label: 'Library', icon: 'library_music' },
    { path: '/playlists', label: 'Playlists', icon: 'queue_music' },
    { path: '/soundboards', label: 'Soundboards', icon: 'grid_view' },
    { path: '/categories', label: 'Categories', icon: 'sell' },
  ];
}
