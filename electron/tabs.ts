import { ElectronBlocker } from '@ghostery/adblocker-electron';
import { app, ipcMain, session, WebContentsView, type BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { Bounds, TabMedia, TabOpenRequest, TabUpdate } from '../shared/tabs.ts';
import { notify } from './notify.ts';
import { getSettings, settingsEvents } from './settings.ts';

interface TabEvents {
  opened: [webContentsId: number];
  closed: [webContentsId: number];
}

/** Emits 'opened' (first finished load: capturable from now on) / 'closed' (right before destroy) with the tab's webContents id. */
export const tabEvents = new EventEmitter<TabEvents>();

interface Tab {
  view: WebContentsView;
  bounds: Bounds;
  favicon: string | null;
  opened: boolean;
  fullscreen: boolean;
}

const PARTITION = 'persist:echo-browser';
const smoke = process.env['ECHO_SMOKE'] === '1';

function httpUrl(url: unknown): string {
  if (typeof url === 'string') {
    try {
      const u = new URL(url);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch { /* falls through */ }
  }
  throw new Error('Only http(s) addresses can be opened');
}

function toBounds(b: Bounds): Bounds {
  const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  return { x: n(b?.x), y: n(b?.y), width: n(b?.width), height: n(b?.height) };
}

export function registerTabs(win: BrowserWindow): void {
  const tabs = new Map<number, Tab>();
  const ses = session.fromPartition(PARTITION);
  const send = (channel: string, payload: unknown) => {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  };

  // A normal Chrome user agent: sites (YouTube) degrade for "Electron/x".
  const appToken = new RegExp(` ${app.getName().replace(/[^\w]/g, '.')}/\\S+`, 'gi');
  ses.setUserAgent(ses.getUserAgent().replace(/ Electron\/\S+/g, '').replace(appToken, ''));

  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

  // --- Ad blocking -------------------------------------------------------------------------------------
  let blocker: Promise<ElectronBlocker | null> | null = null;
  let toasted = false;
  const cacheFile = path.join(app.getPath('userData'), 'adblock-engine.bin');
  const loadBlocker = () => (blocker ??= ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
    path: cacheFile,
    // ponytail: the cached engine never expires; delete adblock-engine.bin to refresh the lists.
    read: (p) => fs.promises.readFile(p),
    write: (p, buf) => fs.promises.writeFile(p, buf),
  }).then((b) => {
    if (smoke) b.on('request-blocked', (r) => console.log(`[tabs] blocked ${r.url.slice(0, 90)}`));
    return b;
  }).catch((err) => {
    blocker = null; // retried at the next tab
    console.error('tabs: ad block lists unavailable', err);
    if (!toasted) {
      toasted = true;
      notify('error', 'Ad blocking lists could not be downloaded. Browsing continues without ad blocking.');
    }
    return null;
  }));
  const applyAdblock = async (): Promise<void> => {
    const b = await loadBlocker();
    if (!b) return;
    const on = getSettings().adblock; // read after the await: the setting may have flipped while loading
    if (on && !b.isBlockingEnabled(ses)) b.enableBlockingInSession(ses);
    else if (!on && b.isBlockingEnabled(ses)) b.disableBlockingInSession(ses);
  };
  settingsEvents.on('changed', (next, prev) => {
    if (next.adblock !== prev.adblock && (next.adblock || blocker)) void applyAdblock();
  });

  // --- Tabs --------------------------------------------------------------------------------------------
  const get = (id: unknown): Tab => {
    const t = typeof id === 'number' ? tabs.get(id) : undefined;
    if (!t) throw new Error('No such tab');
    return t;
  };
  const snapshot = (id: number, t: Tab): TabUpdate => {
    const wc = t.view.webContents;
    return {
      id,
      url: wc.getURL(),
      title: wc.getTitle(),
      favicon: t.favicon,
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      loading: wc.isLoading(),
    };
  };

  function closeTab(id: number): void {
    const t = tabs.get(id);
    if (!t) return;
    tabs.delete(id);
    if (t.opened) tabEvents.emit('closed', id);
    if (!win.isDestroyed()) win.contentView.removeChildView(t.view);
    t.view.webContents.close();
  }

  function createTab(url: string, bounds: Bounds): TabUpdate {
    const view = new WebContentsView({
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    });
    const wc = view.webContents;
    const id = wc.id;
    const t: Tab = { view, bounds, favicon: null, opened: false, fullscreen: false };
    tabs.set(id, t);
    view.setBackgroundColor('#ffffff');
    view.setBounds(bounds);
    view.setVisible(false);
    win.contentView.addChildView(view);

    const update = () => {
      if (!wc.isDestroyed()) send('tabs:updated', snapshot(id, t));
    };
    for (const ev of ['did-start-loading', 'did-stop-loading', 'did-navigate-in-page', 'page-title-updated'] as const) wc.on(ev as 'did-start-loading', update);
    wc.on('did-navigate', () => { t.favicon = null; update(); });
    wc.on('page-favicon-updated', (_e, icons) => { t.favicon = icons.find((i) => /^https?:/i.test(i)) ?? null; update(); });
    wc.on('media-started-playing', () => send('tabs:media', { id, playing: true } satisfies TabMedia));
    wc.on('media-paused', () => send('tabs:media', { id, playing: false } satisfies TabMedia));
    wc.once('did-finish-load', () => {
      t.opened = true;
      tabEvents.emit('opened', id);
    });
    wc.setWindowOpenHandler(({ url: target }) => {
      if (/^https?:\/\//i.test(target)) send('tabs:open-request', { url: target } satisfies TabOpenRequest);
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, target) => {
      if (!/^https?:/i.test(target)) e.preventDefault();
    });
    // HTML fullscreen (YouTube's button): the view covers the whole window until it ends.
    wc.on('enter-html-full-screen', () => {
      t.fullscreen = true;
      const { width, height } = win.getContentBounds();
      view.setBounds({ x: 0, y: 0, width, height });
    });
    wc.on('leave-html-full-screen', () => {
      t.fullscreen = false;
      view.setBounds(t.bounds);
    });

    void wc.loadURL(url).catch(() => undefined); // aborted/failed loads show Chromium's error page
    return snapshot(id, t);
  }

  ipcMain.handle('tabs:create', async (_e, url: unknown, bounds: Bounds) => {
    const href = httpUrl(url);
    await applyAdblock();
    return createTab(href, toBounds(bounds));
  });
  ipcMain.on('tabs:close', (_e, id: unknown) => closeTab(id as number));
  ipcMain.on('tabs:show', (_e, id: unknown, bounds: Bounds) => {
    const t = tabs.get(id as number);
    if (!t) return;
    for (const other of tabs.values()) if (other !== t) other.view.setVisible(false);
    t.bounds = toBounds(bounds);
    if (!t.fullscreen) t.view.setBounds(t.bounds);
    t.view.setVisible(true);
  });
  ipcMain.on('tabs:hide-all', () => {
    for (const t of tabs.values()) t.view.setVisible(false);
  });
  ipcMain.on('tabs:set-bounds', (_e, id: unknown, bounds: Bounds) => {
    const t = tabs.get(id as number);
    if (!t) return;
    t.bounds = toBounds(bounds);
    if (!t.fullscreen) t.view.setBounds(t.bounds);
  });
  ipcMain.on('tabs:navigate', (_e, id: unknown, url: unknown) => {
    void get(id).view.webContents.loadURL(httpUrl(url)).catch(() => undefined);
  });
  ipcMain.on('tabs:back', (_e, id: unknown) => get(id).view.webContents.navigationHistory.goBack());
  ipcMain.on('tabs:forward', (_e, id: unknown) => get(id).view.webContents.navigationHistory.goForward());
  ipcMain.on('tabs:reload', (_e, id: unknown) => get(id).view.webContents.reload());
  ipcMain.on('tabs:stop', (_e, id: unknown) => get(id).view.webContents.stop());

  win.on('closed', () => {
    for (const id of [...tabs.keys()]) closeTab(id);
  });

  // Smoke tests only: run JS inside a tab and read back its native bounds (nothing else can reach into a tab).
  if (smoke) {
    tabEvents.on('opened', (id) => console.log(`[tabs] opened ${id}`));
    tabEvents.on('closed', (id) => console.log(`[tabs] closed ${id}`));
    ipcMain.handle('tabs:test-eval', async (_e, id: number, js: string) => {
      const t = get(id);
      return { bounds: t.view.getBounds(), visible: t.view.getVisible(), result: await t.view.webContents.executeJavaScript(js) };
    });
  }
}
