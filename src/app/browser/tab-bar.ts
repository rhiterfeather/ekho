import { Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, inject, viewChild } from '@angular/core';
import { KeyClick } from '../core/key-click';
import { Reorder } from '../core/reorder';
import { BrowserTabs } from './browser-tabs';

// The 40px row above the content; it is the window's drag region. The 140px right padding keeps tabs
// clear of the native window buttons (titleBarOverlay). The active tab is the page's color, outlined in aqua, and runs into it.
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
      <!-- The logo's mark (public/ekho-icon.svg) without its circle, which would vanish into the tab. -->
      <svg aria-hidden="true" class="logo" viewBox="0 0 648 648">
        <defs>
          <linearGradient id="ekho-logo" gradientUnits="userSpaceOnUse" x1="0" y1="648" x2="648" y2="0">
            <stop offset="0" stop-color="#fabd2f" />
            <stop offset="0.5" stop-color="#b8bb26" />
            <stop offset="1" stop-color="#8ec07c" />
          </linearGradient>
        </defs>
        <path
          fill="url(#ekho-logo)"
          d="M0 191.15 A18 18 0 0 1 16.31 173.23 A174 174 0 0 0 173.23 16.31 A18 18 0 0 1 191.15 0 L255.37 0 A18 18 0 0 1 273.32 19.27 A274 274 0 0 1 110.73 250.63 A18 18 0 0 0 100 267.1 L100 322.06 A18 18 0 0 0 124.19 338.96 A361 361 0 0 0 360.59 17.15 A18 18 0 0 1 378.57 0 L442.63 0 A18 18 0 0 1 460.62 18.73 A461 461 0 0 1 113.57 446.79 A18 18 0 0 0 100 464.24 L100 516.7 A18 18 0 0 0 122.01 534.25 A548 548 0 0 0 547.72 17.43 A18 18 0 0 1 565.71 0 L629.74 0 A18 18 0 0 1 647.74 18.51 A648 648 0 0 1 18.51 647.74 A18 18 0 0 1 0 629.74 Z"
        />
      </svg>
      Ekho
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
    @use 'sass:list';
    @use 'sass:math';
    @use 'sass:string';
    // $radius: the tab's top corners and the active tab's feet. $gap: above and below the hover rectangle (centering it
    // on the title), whose radius is $radius - $gap to follow the foot's curve. $tab-gap: between tabs, the same space.
    $radius: 10px;
    $gap: 3px;
    $tab-gap: $gap;
    $add-gap: 2px; // before the + button
    // A foot's curve, outlined in aqua that fades down it. Gradients can't fade along a curve, so the foot is cut into $n
    // slices, each the same arc (its center kept at the foot's corner) in a slightly fainter tint. $x: 0 left, 100% right.
    $n: 5;
    $tail: 12%; // aqua at the foot of the side lines, where the arc starts fading from
    @function foot($x) {
      $layers: ();
      @for $i from 0 to $n {
        $tint: 'color-mix(in srgb, var(--select) #{math.div($tail * ($n - $i - 0.5), $n)}, var(--bg-0))';
        $layers: list.append(
          $layers,
          string.unquote(
            'radial-gradient(circle at #{$x} #{-$i * 100%}, transparent #{$radius - 1.5px}, #{$tint} #{$radius - 1px}, #{$tint} #{$radius - 0.5px}, var(--bg-0) #{$radius}) 0 #{math.div($i * 100%, $n - 1)} / 100% #{math.div(100%, $n)} no-repeat'
          ),
          comma
        );
      }
      @return $layers;
    }
    $fade: 16px; // tabs dissolve over this much at an end with more tabs hidden
    :host {
      display: flex;
      align-items: flex-end;
      min-width: 0;
      // 24px = the page's 14px corner radius (app.scss .content) + this foot: the home tab's left foot meets the page's
      // straight top edge, not its rounded corner.
      padding: 0 140px 0 24px;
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
      // The padding keeps the active tab's feet inside the scroll box. The negative margins take it back out of the
      // layout, leaving $tab-gap after the home tab and nothing before the + button's margin.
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
      padding: 0 $radius;
      margin: 0 (-$radius) 0 ($tab-gap - $radius);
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
          inset: $gap 0;
          z-index: -1;
          border-radius: $radius - $gap;
          background: var(--bg-3);
        }
      }
      &.active {
        // The 1px transparent side/top border is where the outline is painted (the padding gives it back). Only here: a border
        // on every tab would clip the hover rectangle (overflow clips at the padding box) 1px short of the tab's edge.
        // Bottom padding cancels the border's 1px so the content doesn't shift half a pixel when the tab is selected.
        padding: 0 5px 1px 9px;
        border: 1px solid transparent;
        border-bottom: 0;
        // Aqua outline (the border area) on the top and sides: 60% at the top, fading to $tail by the curved feet, which
        // carry it on, fading out down to the page.
        background:
          linear-gradient(var(--bg-0), var(--bg-0)) padding-box,
          linear-gradient(color-mix(in srgb, var(--select) 60%, transparent), color-mix(in srgb, var(--select) #{$tail}, var(--bg-0))) 0 0 /
            100% calc(100% - #{$radius}) no-repeat border-box,
          var(--bg-0);
        color: var(--text);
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
          background: foot(0);
        }
        &::after {
          right: -$radius;
          background: foot(100%);
        }
      }
    }
    .home {
      flex: none;
      min-width: 0;
      padding: 0 14px;
      font-weight: 500;
      &.active {
        padding: 0 13px 1px;
        color: var(--select);
      }
    }
    .logo {
      flex: none;
      width: 14px;
      height: 14px;
      // The text has no descenders, so centering the mark on the line leaves it low: lift its center onto the letters'.
      margin-bottom: 2px;
    }
    .fav {
      // The text's letters ride above its line's center, so lift the icon's center onto them (like .logo).
      margin-bottom: 2px;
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
