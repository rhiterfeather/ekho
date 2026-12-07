import { moveItemInArray } from '@angular/cdk/drag-drop';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import type { Bounds } from '../../../shared/tabs';
import { ekho, ipcErrorMessage } from '../core/ekho';
import { NotifyService } from '../core/notify';
import { sameList } from '../core/same-list';
import { SettingsStore } from '../core/settings-store';
import { hostOf, resolveInput } from './url-input';

export interface BrowserTab {
  /** webContents id; negative while the tab has no view yet (new tab page, or restored and not selected yet). */
  id: number;
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  playing: boolean;
  muted: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

@Injectable({ providedIn: 'root' })
export class BrowserTabs {
  private readonly settings = inject(SettingsStore);
  private readonly notify = inject(NotifyService);

  readonly tabs = signal<BrowserTab[]>([]);
  /** Active tab id; null = the Ekho home tab. */
  readonly activeTab = signal<number | null>(null);
  readonly current = computed(() => this.tabs().find((t) => t.id === this.activeTab()) ?? null);
  private readonly urls = computed(
    () =>
      this.tabs()
        .map((t) => t.url)
        .filter(Boolean),
    { equal: sameList },
  );
  /** Where the host's placeholder sits; new views are created there. */
  areaBounds: Bounds = { x: 0, y: 0, width: 800, height: 600 };

  private nextLocalId = -1;
  private readonly creating = new Set<number>();

  constructor() {
    ekho.on('tabs:updated', ({ title, ...u }) => this.patch(u.id, title ? { ...u, title } : u)); // an empty title keeps the old one
    ekho.on('tabs:media', (m) => this.patch(m.id, { playing: m.playing }));
    ekho.on('tabs:open-request', (r) => this.open(r.url));

    // Restore the saved tabs without views: a view is created when the tab is first selected, so nothing plays by itself.
    const saved = this.settings.settings()?.tabs ?? [];
    this.tabs.set(saved.map((url) => this.blank(url)));
    // Persist the open tabs' URLs (debounced); the first run happens after the restore above, so it never wipes them.
    // Reads `urls`, not `tabs`: title/loading/playing updates don't trigger a save.
    effect((onCleanup) => {
      const urls = this.urls();
      const timer = setTimeout(() => void this.settings.set({ tabs: urls }), 500);
      onCleanup(() => clearTimeout(timer));
    });
    // A change made in the last 500 ms before closing (main skips the write when nothing changed).
    window.addEventListener('beforeunload', () => void this.settings.set({ tabs: this.urls() }));
  }

  showHome(): void {
    this.activeTab.set(null);
  }

  open(url?: string): void {
    const tab = this.blank(url ?? '');
    this.tabs.update((t) => [...t, tab]);
    void this.select(tab.id);
  }

  async select(id: number): Promise<void> {
    this.activeTab.set(id);
    const tab = this.tabs().find((t) => t.id === id);
    if (tab && id < 0 && tab.url) await this.createView(tab);
  }

  close(id: number): void {
    const list = this.tabs();
    const i = list.findIndex((t) => t.id === id);
    if (i < 0) return;
    if (id > 0) ekho.send('tabs:close', id);
    const rest = list.filter((t) => t.id !== id);
    this.tabs.set(rest);
    if (this.activeTab() === id) {
      const next = rest[i] ?? rest[i - 1];
      if (next) void this.select(next.id);
      else this.showHome();
    }
  }

  /** Moves tab `id` to the place of tab `toId`; the saved URLs follow the order. */
  move(id: number, toId: number): void {
    const list = [...this.tabs()];
    const from = list.findIndex((t) => t.id === id);
    const to = list.findIndex((t) => t.id === toId);
    if (from < 0 || to < 0) return;
    moveItemInArray(list, from, to);
    this.tabs.set(list);
  }

  toggleMute(id: number): void {
    const tab = this.tabs().find((t) => t.id === id);
    if (!tab || id < 0) return;
    this.patch(id, { muted: !tab.muted });
    ekho.send('mixer:set-muted', id, !tab.muted);
  }

  /** `input` is a URL, a bare domain or a search term. */
  async navigate(id: number, input: string): Promise<void> {
    if (!input.trim()) return;
    const url = resolveInput(input);
    const tab = this.tabs().find((t) => t.id === id);
    if (!tab) return;
    if (id > 0) ekho.send('tabs:navigate', id, url);
    else await this.createView({ ...tab, url });
  }

  back(id: number): void {
    ekho.send('tabs:back', id);
  }
  forward(id: number): void {
    ekho.send('tabs:forward', id);
  }
  reload(id: number): void {
    ekho.send('tabs:reload', id);
  }
  stop(id: number): void {
    ekho.send('tabs:stop', id);
  }

  private blank(url: string): BrowserTab {
    return {
      id: this.nextLocalId--,
      url,
      title: url ? hostOf(url) : 'New Tab',
      favicon: null,
      loading: false,
      playing: false,
      muted: false,
      canGoBack: false,
      canGoForward: false,
    };
  }

  private patch(id: number, changes: Partial<BrowserTab>): void {
    this.tabs.update((list) => list.map((t) => (t.id === id ? { ...t, ...changes } : t)));
  }

  /** Creates the native view of a viewless tab and swaps its local id for the webContents id. */
  private async createView(tab: BrowserTab): Promise<void> {
    if (this.creating.has(tab.id)) return;
    this.creating.add(tab.id);
    try {
      const snap = await ekho.invoke('tabs:create', tab.url, this.areaBounds);
      if (!this.tabs().some((t) => t.id === tab.id)) {
        ekho.send('tabs:close', snap.id); // closed while its view was being created
        return;
      }
      if (this.activeTab() === tab.id) this.activeTab.set(snap.id);
      this.patch(tab.id, { ...snap, title: snap.title || hostOf(snap.url || tab.url) });
    } catch (err) {
      this.notify.error(`Could not open ${tab.url}: ${ipcErrorMessage(err)}`);
    } finally {
      this.creating.delete(tab.id);
    }
  }
}
