import { Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, inject, viewChild } from '@angular/core';
import { KeyClick } from '../core/key-click';
import { Reorder } from '../core/reorder';
import { BrowserTabs } from './browser-tabs';

// The 40px row above the content; it is the window's drag region. The 140px right padding keeps tabs
// clear of the native window buttons (titleBarOverlay).
@Component({
  selector: 'ekho-tab-bar',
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
      <span aria-hidden="true" class="icon">graphic_eq</span>Ekho
    </button>
    <div class="viewport" #viewport>
      <div class="strip" #strip (scroll)="markHidden()" (wheel)="strip.scrollLeft = strip.scrollLeft + $event.deltaY">
        @for (t of tabs.tabs(); track t.id) {
          <div
            class="tab no-drag"
            role="button"
            ekhoKeyClick
            [ekhoReorder]="'' + t.id"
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
    </div>
    <button type="button" class="add no-drag" title="New tab" (click)="tabs.open()">
      <span aria-hidden="true" class="icon">add</span>
    </button>
  `,
  styles: `
    // $radius: the tab's top corners and the active tab's feet. $gap: below the hover rectangle, whose radius is
    // $radius - $gap to follow the foot's curve. $tab-gap: between tabs, 1px under $gap so the two spaces look equal.
    $radius: 10px;
    $gap: 4px;
    $tab-gap: 3px;
    $add-gap: 2px; // before the + button
    $fade: 16px; // tabs dissolve over this much at an end with more tabs hidden
    :host {
      display: flex;
      align-items: flex-end;
      min-width: 0;
      padding: 0 140px 0 8px;
      background: var(--bg-chrome);
      border-bottom: 1px solid var(--border);
    }
    // Holds the strip and, over its ends, a shadow wherever tabs are hidden (see markHidden).
    .viewport {
      display: flex;
      align-items: flex-end;
      min-width: 0;
      position: relative;
      &::before,
      &::after {
        position: absolute;
        top: 0;
        bottom: 0;
        width: $fade;
        z-index: 2;
        pointer-events: none;
        // An oval that dies out on every side: no hard edge.
        background: radial-gradient(closest-side, rgb(0 0 0 / 35%), transparent);
      }
      &.more-left::before {
        content: '';
        left: $tab-gap;
      }
      &.more-right::after {
        content: '';
        right: 0;
      }
      &.more-left .strip {
        --clip-left: #{$radius};
        --fade-left: #{$fade};
      }
      &.more-right .strip {
        --clip-right: #{$radius};
        --fade-right: #{$fade};
      }
    }
    .strip {
      display: flex;
      align-items: flex-end;
      gap: $tab-gap;
      min-width: 0;
      // Too many tabs to fit: scroll (wheel or the active tab) rather than slide under the window buttons.
      // The padding keeps the active tab's feet and its 1px overlap of the bottom rule inside the scroll box. The negative
      // margins take it back out of the layout, leaving $tab-gap after the home tab and nothing before the + button's margin.
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
      // Scrolling the active tab into view keeps it clear of the fade, and lets the end tabs scroll all the way.
      scroll-padding-inline: $radius + $fade;
      // The side padding lies over the home tab and the + button. While tabs are hidden past an end, that end's padding is
      // clipped so they can't show there, and they fade out next to it. At rest it stays open for the active tab's feet.
      --clip-left: 0px;
      --clip-right: 0px;
      --fade-left: 0px;
      --fade-right: 0px;
      clip-path: inset(0 var(--clip-right) 0 var(--clip-left));
      mask-image: linear-gradient(
        to right,
        transparent var(--clip-left),
        #000 calc(var(--clip-left) + var(--fade-left)),
        #000 calc(100% - var(--clip-right) - var(--fade-right)),
        transparent calc(100% - var(--clip-right))
      );
      padding: 0 $radius 1px;
      margin: 0 (-$radius) -1px ($tab-gap - $radius);
      // No browser tabs: drop it, so the + button follows the home tab as it would the last tab.
      &:empty {
        display: none;
      }
    }
    .tab {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 0 1 190px;
      // Narrower than this the titles are unreadable: the strip scrolls instead.
      min-width: 120px;
      height: 32px;
      padding: 0 6px 0 10px;
      border: 0;
      border-radius: $radius $radius 0 0;
      background: transparent;
      color: var(--text-dim);
      font: inherit;
      cursor: pointer;
      overflow: hidden;
      // Positioned: the home tab stays above the strip's padding, which overlaps it.
      position: relative;
      isolation: isolate;
      // Hover is a floating rounded rectangle, not a tab shape.
      &:not(.active):hover {
        color: var(--text);
        &::before {
          content: '';
          position: absolute;
          inset: 2px 0 $gap;
          z-index: -1;
          border-radius: $radius - $gap;
          background: var(--bg-3);
        }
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
        z-index: 1;
        overflow: visible;
        &::before,
        &::after {
          content: '';
          position: absolute;
          bottom: 0;
          width: $radius;
          height: $radius;
          pointer-events: none;
        }
        &::before {
          left: -$radius;
          background: radial-gradient(
            circle at 0 0,
            transparent $radius - 1.5px,
            var(--border) $radius - 1px $radius - 0.25px,
            var(--bg-0) $radius + 0.25px
          );
        }
        &::after {
          right: -$radius;
          background: radial-gradient(
            circle at 100% 0,
            transparent $radius - 1.5px,
            var(--border) $radius - 1px $radius - 0.25px,
            var(--bg-0) $radius + 0.25px
          );
        }
      }
    }
    .home {
      flex: none;
      min-width: 0;
      padding: 0 14px;
      font-weight: 500;
      &.active {
        color: var(--select);
        padding-inline: 13px;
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
      margin: 0 0 2px $add-gap;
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
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');

  constructor() {
    // What is hidden changes with scrolling (template), the window's width and the number of tabs.
    const resize = new ResizeObserver(() => this.markHidden());
    inject(DestroyRef).onDestroy(() => resize.disconnect());
    afterNextRender(() => resize.observe(this.strip()!.nativeElement));
    afterRenderEffect(() => {
      this.tabs.tabs();
      this.markHidden();
    });
    // A new or selected tab scrolled out of the strip: bring it into view.
    afterRenderEffect(() => {
      this.tabs.activeTab();
      this.strip()?.nativeElement.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  /** Flags the ends of the strip that have tabs scrolled past them. */
  protected markHidden(): void {
    const strip = this.strip()?.nativeElement;
    const classes = this.viewport()?.nativeElement.classList;
    if (!strip || !classes) return;
    classes.toggle('more-left', strip.scrollLeft > 1);
    classes.toggle('more-right', strip.scrollLeft < strip.scrollWidth - strip.clientWidth - 1);
  }
}
