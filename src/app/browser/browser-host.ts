import { Component, DestroyRef, ElementRef, computed, effect, inject, linkedSignal, untracked, viewChild } from '@angular/core';
import { ekho } from '../core/ekho';
import { BrowserTabs } from './browser-tabs';

const QUICK_LINKS = [
  { name: 'YouTube', url: 'https://www.youtube.com', icon: 'smart_display', color: 'var(--red)' },
  { name: 'YouTube Music', url: 'https://music.youtube.com', icon: 'library_music', color: 'var(--orange)' },
  { name: 'SoundCloud', url: 'https://soundcloud.com', icon: 'cloud', color: 'var(--gold)' },
  { name: 'Tabletop Audio', url: 'https://tabletopaudio.com', icon: 'casino', color: 'var(--green)' },
];

// Fills the content area while a browser tab is active. The tab's native view sits exactly on the
// placeholder (native views always render above the page, so nothing here may pop up over it).
@Component({
  selector: 'ekho-browser-host',
  template: `
    @if (tab(); as t) {
      <div class="wrap">
        <div class="bar">
          <button type="button" class="icon-btn" title="Back" [disabled]="!t.canGoBack" (click)="tabs.back(t.id)">
            <span aria-hidden="true" class="icon">arrow_back</span>
          </button>
          <button type="button" class="icon-btn" title="Forward" [disabled]="!t.canGoForward" (click)="tabs.forward(t.id)">
            <span aria-hidden="true" class="icon">arrow_forward</span>
          </button>
          @if (t.loading) {
            <button type="button" class="icon-btn" title="Stop" (click)="tabs.stop(t.id)">
              <span aria-hidden="true" class="icon">close</span>
            </button>
          } @else {
            <button type="button" class="icon-btn" title="Reload" [disabled]="t.id < 0" (click)="tabs.reload(t.id)">
              <span aria-hidden="true" class="icon">refresh</span>
            </button>
          }
          <input
            class="input url mono"
            spellcheck="false"
            placeholder="Search or type an address"
            aria-label="Address"
            [value]="draft()"
            #address
            (input)="draft.set(address.value)"
            (focus)="address.select()"
            (keydown.enter)="go(t.id, draft()); address.blur()"
            (keydown.escape)="draft.set(t.url); address.blur()"
          />
          <button
            type="button"
            class="icon-btn"
            [class.muted]="t.muted"
            [title]="t.muted ? 'Unmute tab' : 'Mute tab'"
            [disabled]="t.id < 0"
            (click)="tabs.toggleMute(t.id)"
          >
            <span aria-hidden="true" class="icon">{{ t.muted ? 'volume_off' : 'volume_up' }}</span>
          </button>
        </div>
        <div class="area" #area>
          @if (t.id < 0 && !t.url) {
            <div class="start">
              <h1 class="gradient-text">Where to?</h1>
              <input
                class="input search"
                spellcheck="false"
                placeholder="Search the web or type an address"
                aria-label="Search the web or type an address"
                #where
                (keydown.enter)="go(t.id, where.value)"
              />
              <div class="links">
                @for (l of links; track l.name) {
                  <button type="button" class="link card" [style.--c]="l.color" (click)="go(t.id, l.url)">
                    <span aria-hidden="true" class="icon">{{ l.icon }}</span>
                    {{ l.name }}
                  </button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      background: var(--bg-0);
    }
    .wrap {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 4px;
      flex: none;
      height: 44px;
      padding: 0 10px;
      background: var(--bg-1); // no rule under it: the page's rounded top corners (electron/tabs.ts) blend into it
    }
    .url {
      flex: 1;
      min-width: 0;
      margin: 0 6px;
      border-radius: 16px;
      padding: 0 14px;
      font-size: 13px;
    }
    .muted {
      color: var(--red);
    }
    .area {
      position: relative;
      flex: 1;
      min-height: 0;
    }
    .start {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 22px;
      background: radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--yellow) 9%, var(--bg-0)), var(--bg-0) 70%);
    }
    h1 {
      font-size: 30px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .search {
      width: min(520px, 80%);
      height: 44px;
      border-radius: 22px;
      padding: 0 20px;
      font-size: 15px;
    }
    .links {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
    }
    .link {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      width: 124px;
      padding: 16px 8px;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      .icon {
        font-size: 28px;
        color: var(--c);
      }
      &:hover {
        border-color: var(--c);
      }
    }
  `,
})
export class BrowserHost {
  protected readonly tabs = inject(BrowserTabs);
  protected readonly links = QUICK_LINKS;
  protected readonly tab = this.tabs.current;
  /** The tab's id and address only: every load/title/favicon/media update makes a new tab object. */
  private readonly address = computed(() => ({ id: this.tab()?.id, url: this.tab()?.url ?? '' }), {
    equal: (a, b) => a.id === b.id && a.url === b.url,
  });
  /** What the URL bar shows: the tab's address until the user types (reset when the address or tab changes). */
  protected readonly draft = linkedSignal(() => this.address().url);
  private readonly area = viewChild<ElementRef<HTMLElement>>('area');
  /** Id of the tab whose native view should be showing; null = none (home, start page, view not created yet). */
  private readonly viewId = computed(() => {
    const t = this.tab();
    return t && t.id > 0 ? t.id : null;
  });

  constructor() {
    // Puts the native view on the placeholder. Runs on every size change of the placeholder and window;
    // skips the IPC when that view already sits at those bounds (main only hides views when told to below).
    let shown = '';
    const sync = () => {
      const r = this.area()?.nativeElement.getBoundingClientRect();
      if (!r || !r.width || !r.height) return;
      const b = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
      this.tabs.areaBounds = b;
      const id = this.viewId();
      const key = `${id} ${b.x} ${b.y} ${b.width} ${b.height}`;
      if (id === null || key === shown) return;
      shown = key;
      ekho.send('tabs:show', id, b);
    };
    const observer = new ResizeObserver(sync);
    const destroyRef = inject(DestroyRef);
    window.addEventListener('resize', sync);
    destroyRef.onDestroy(() => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
    });

    effect(() => {
      const el = this.area();
      observer.disconnect();
      if (el) observer.observe(el.nativeElement); // fires once on observe: that is the first sync of a new placeholder
      if (this.viewId() === null) {
        shown = '';
        ekho.send('tabs:hide-all');
      }
    });
    // A view appearing for the active tab (created lazily) or the active tab changing: sync again.
    effect(() => {
      if (this.viewId() !== null) untracked(sync);
    });
  }

  protected go(id: number, input: string): void {
    void this.tabs.navigate(id, input);
  }
}
