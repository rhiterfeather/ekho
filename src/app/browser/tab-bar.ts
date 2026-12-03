import { Component, inject } from '@angular/core';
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
    <button type="button" class="tab home no-drag" [class.active]="tabs.activeTab() === null" (click)="tabs.showHome()">
      <span class="icon">graphic_eq</span>Echo
    </button>
    <div class="strip">
      @for (t of tabs.tabs(); track t.id) {
        <div
          class="tab no-drag"
          role="button"
          echoKeyClick
          [echoReorder]="'' + t.id"
          (moved)="tabs.move(+$event, t.id)"
          [class.active]="t.id === tabs.activeTab()"
          [title]="t.title"
          (click)="tabs.select(t.id)"
          (auxclick)="$event.button === 1 && tabs.close(t.id)"
        >
          @if (t.loading) {
            <span class="spin"></span>
          } @else if (t.favicon) {
            <img class="fav" [src]="t.favicon" alt="" />
          } @else {
            <span class="icon fav">public</span>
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
              <span class="icon">{{ t.muted ? 'volume_off' : 'volume_up' }}</span>
            </button>
          }
          <button type="button" class="mini" title="Close tab" (click)="$event.stopPropagation(); tabs.close(t.id)">
            <span class="icon">close</span>
          </button>
        </div>
      }
    </div>
    <button type="button" class="add no-drag" title="New tab" (click)="tabs.open()"><span class="icon">add</span></button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      min-width: 0;
      padding: 0 140px 0 8px;
      background: var(--bg-1);
      border-bottom: 1px solid var(--border);
    }
    .strip {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      min-width: 0;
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
        background: var(--bg-2);
        color: var(--text);
      }
      &.active {
        background: var(--bg-0);
        color: var(--text);
        box-shadow: inset 0 2px 0 var(--select-line);
      }
    }
    .home {
      flex: none;
      padding: 0 14px;
      font-weight: 500;
      &.active {
        color: var(--select);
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
}
