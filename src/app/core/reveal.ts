import { Injectable, Injector, afterNextRender, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BrowserTabs } from '../browser/browser-tabs';

/** "Where is that?": opens a page and scrolls to one of its items, which the page marks with `[attr.data-reveal]="itemId"`. */
@Injectable({ providedIn: 'root' })
export class Reveal {
  private readonly router = inject(Router);
  private readonly tabs = inject(BrowserTabs);
  private readonly injector = inject(Injector);
  /** The item being revealed, until it is scrolled to: a page that hides it (crate search and filters) shows it first. */
  readonly target = signal<string | null>(null);

  async go(route: unknown[], id: string): Promise<void> {
    this.tabs.showHome();
    this.target.set(id);
    await this.router.navigate(route);
    afterNextRender(
      () => {
        document.querySelector(`[data-reveal="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        this.target.set(null);
      },
      { injector: this.injector },
    );
  }
}
