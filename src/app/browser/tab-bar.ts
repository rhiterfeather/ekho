import { Component, ElementRef, afterRenderEffect, inject, viewChild } from '@angular/core';
import { KeyClick } from '../core/key-click';
import { Reorder } from '../core/reorder';
import { BrowserTabs } from './browser-tabs';

// The 40px row above the content; it is the window's drag region. The 140px right padding keeps tabs
// clear of the native window buttons (titleBarOverlay).
@Component({
  selector: 'echo-tab-bar',
  imports: [KeyClick, Reorder],
  host: { class: 'drag' },
  template: `
    <button
      type="button"
      class="tab home no-drag"
      [class.active]="tabs.activeTab() === null"
      [attr.aria-current]="tabs.activeTab() === null ? 'page' : null"
      (click)="tabs.showHome()"
    >
      <span aria-hidden="true" class="icon">graphic_eq</span>Echo
    </button>
    <div class="strip" #strip (wheel)="strip.scrollLeft = strip.scrollLeft + $event.deltaY">
      @for (t of tabs.tabs(); track t.id) {
        <div
          class="tab no-drag"
          role="button"
          echoKeyClick
          [echoReorder]="'' + t.id"
          (moved)="tabs.move(+$event, t.id)"
          [class.active]="t.id === tabs.activeTab()"
          [attr.aria-current]="t.id === tabs.activeTab() ? 'page' : null"
          [title]="t.title"
          (click)="tabs.select(t.id)"
          (auxclick)="$event.button === 1 && tabs.close(t.id)"
        >
          @if (t.loading) {
            <span class="spin"></span>
          } @else if (t.favicon) {
            <img class="fav" [src]="t.favicon" alt="" />
          } @else {
            <span aria-hidden="true" class="icon fav">public</span>
          }
          <span class="title">{{ t.title }}</span>
          @if (t.playing || t.muted) {
            <button
              type="button"
              class="mini"
              [class.muted]="t.muted"
              [title]="t.muted ? 'Unmute tab' : 'Mute tab'"
              (click)="$event.stopPropagation(); tabs.toggleMute(t.id)"
            >
              <span aria-hidden="true" class="icon">{{ t.muted ? 'volume_off' : 'volume_up' }}</span>
            </button>
          }
          <button type="button" class="mini" title="Close tab" (click)="$event.stopPropagation(); tabs.close(t.id)">
            <span aria-hidden="true" class="icon">close</span>
          </button>
        </div>
      }
    </div>
    <button type="button" class="add no-drag" title="New tab" (click)="tabs.open()">
      <span aria-hidden="true" class="icon">add</span>
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      min-width: 0;
      padding: 0 140px 0 8px;
      background: var(--bg-chrome);
      border-bottom: 1px solid var(--border);
    }
    .strip {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      min-width: 0;
      // Too many tabs to fit: scroll (wheel or the active tab) rather than slide under the window buttons.
      // The padding keeps the active tab's feet and its 1px overlap of the bottom rule inside the scroll box;
      // the negative margins cancel it in the layout (host gap 4px).
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
      padding: 0 8px 1px;
      margin: 0 -4px -1px;
      // No browser tabs: drop it, or the host gap is counted on both sides of it.
      &:empty {
        display: none;
      }
    }
    .tab {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 0 1 190px;
      min-width: 36px;
      height: 32px;
      padding: 0 6px 0 10px;
      border: 0;
      border-radius: 8px 8px 0 0;
      background: transparent;
      color: var(--text-dim);
      font: inherit;
      cursor: pointer;
      overflow: hidden;
      &:hover {
        background: var(--bg-3);
        color: var(--text);
      }
      &.active {
        background: var(--bg-0);
        color: var(--text);
        // The bar's rule carries on around the tab; its top edge doubles as the accent line.
        border: 1px solid var(--border);
        border-bottom: 0;
        border-top-color: var(--select-line);
        box-shadow: inset 0 1px 0 var(--select-line);
        // Covers the bar's bottom rule so the tab runs into the page.
        height: 33px;
        margin-bottom: -1px;
        padding-bottom: 1px;
        // 1px less each side offsets the side borders: the title gets the same room as when inactive.
        padding-inline: 9px 5px;
        // Curved feet sit outside the tab, so it cannot clip; min-width keeps its content inside.
        position: relative;
        z-index: 1;
        overflow: visible;
        min-width: 96px;
        &::before,
        &::after {
          content: '';
          position: absolute;
          bottom: 0;
          width: 8px;
          height: 8px;
          pointer-events: none;
        }
        &::before {
          left: -8px;
          background: radial-gradient(circle at 0 0, transparent 6.5px, var(--border) 7px 7.75px, var(--bg-0) 8.25px);
        }
        &::after {
          right: -8px;
          background: radial-gradient(circle at 100% 0, transparent 6.5px, var(--border) 7px 7.75px, var(--bg-0) 8.25px);
        }
      }
    }
    .home {
      flex: none;
      padding: 0 14px;
      font-weight: 500;
      &.active {
        color: var(--select);
        padding-inline: 13px;
        // It never shrinks, so it needs no minimum; one would widen it and push the other tabs over.
        min-width: 0;
      }
    }
    .fav {
      flex: none;
      width: 16px;
      height: 16px;
      font-size: 16px;
      object-fit: contain;
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      text-align: left;
    }
    .spin {
      flex: none;
      width: 14px;
      height: 14px;
      margin: 1px;
      border: 2px solid var(--bg-3);
      border-top-color: var(--yellow);
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .mini {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 20px;
      height: 20px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
      .icon {
        font-size: 15px;
      }
      &:hover {
        background: var(--bg-3);
      }
      &.muted {
        color: var(--red);
        background: color-mix(in srgb, var(--red) 16%, transparent);
      }
    }
    .add {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 28px;
      height: 28px;
      margin-bottom: 2px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text-dim);
      cursor: pointer;
      &:hover {
        background: var(--bg-3);
        color: var(--yellow);
      }
    }
  `,
})
export class TabBar {
  protected readonly tabs = inject(BrowserTabs);
  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');

  constructor() {
    // A new or selected tab scrolled out of the strip: bring it into view.
    afterRenderEffect(() => {
      this.tabs.activeTab();
      this.strip()?.nativeElement.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
}
