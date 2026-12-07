import { adsAndTrackingLists, CosmeticFilter, ElectronBlocker, Request } from '@ghostery/adblocker-electron';
import { app, ipcMain, net, session, WebContentsView, type BrowserWindow } from 'electron';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { Events } from '../shared/ipc.ts';
import type { Bounds, TabUpdate } from '../shared/tabs.ts';
import { emit, handle, listen } from './ipc.ts';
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

const PARTITION = 'persist:ekho-browser';
const smoke = process.env['EKHO_SMOKE'] === '1';
// The page area's corner radius (src/app/app.scss .content): the view's bottom corners sit on its rounded ones. Its top
// corners get the same rounding (one radius for all four) and blend into the address bar above.
const VIEW_RADIUS = 14;

function httpUrl(url: unknown): string {
  if (typeof url === 'string') {
    try {
      const u = new URL(url);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch {
      /* falls through */
    }
  }
  throw new Error('Only http(s) addresses can be opened');
}

// uBO's YouTube fix (the serverContract scriptlet) sends the first player request unchanged and, when YouTube
// stalls it, retries with the next marker (channel, yahi, inline, oaeb); YouTube shows "Experiencing interruptions?"
// for each failed try at load. The retry is triggered before the snackbar renders (Map.has('onSnackbarMessage')),
// so hiding it changes nothing else. uBO hid the old toast the same way (###toast:has(...)); this is the newer
// snackbar-view-model. ponytail: English text only; other snackbars reuse the container and show again.
const HIDE_YT_INTERRUPTIONS = `new MutationObserver(() => {
  for (const s of document.querySelectorAll('snackbar-container')) {
    const display = /^Experiencing interruptions\\?$/.test(s.textContent.trim()) ? 'none' : '';
    if (s.style.display !== display) s.style.display = display;
  }
}).observe(document, { childList: true, subtree: true, characterData: true });`;

function toBounds(b: Bounds): Bounds {
  const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  return { x: n(b?.x), y: n(b?.y), width: n(b?.width), height: n(b?.height) };
}

export function registerTabs(win: BrowserWindow): void {
  const tabs = new Map<number, Tab>();
  const ses = session.fromPartition(PARTITION);
  const send = <C extends keyof Events>(channel: C, payload: Events[C]) => {
    if (!win.isDestroyed()) emit(win.webContents, channel, payload);
  };

  // A normal Chrome user agent: sites (YouTube) degrade for "Electron/x".
  const appToken = new RegExp(` ${app.getName().replace(/[^\w]/g, '.')}/\\S+`, 'gi');
  ses.setUserAgent(
    ses
      .getUserAgent()
      .replace(/ Electron\/\S+/g, '')
      .replace(appToken, ''),
  );

  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
  // The mixer's tab capture asks the captured tab's session, as 'display-capture' from the mixer's file:// origin.
  const isMixerCapture = (permission: string, details: object) =>
    permission === 'display-capture' && 'securityOrigin' in details && String(details.securityOrigin).startsWith('file:');
  ses.setPermissionRequestHandler((_wc, permission, callback, details) =>
    callback(allowed.has(permission) || isMixerCapture(permission, details)),
  );
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

  // --- Ad blocking -------------------------------------------------------------------------------------
  let blocker: Promise<ElectronBlocker | null> | null = null;
  let engine: ElectronBlocker | null = null; // the loaded blocker, for the synchronous scriptlet lookup
  let toasted = false;
  const cacheFile = path.join(app.getPath('userData'), 'adblock-lists.bin');
  // Ghostery's mirror of these lists (github.com/ghostery/adblocker .../assets) stopped updating in August 2026, so
  // its YouTube workaround was months old: it reloads the video (loadVideoById) on every stall while its request
  // edits no longer reach YouTube's (fetch, gzip) player requests -> repeated reloads + "Experiencing interruptions?".
  // Same lists, fetched from uBlock Origin's and EasyList's own repos. Scriptlet code still comes from Ghostery's
  // resources.json. ponytail: if upstream renames a list, the build fails and the stale cache stays in use.
  const lists = adsAndTrackingLists.map((u) =>
    u
      .replace(/^.*\/assets\/ublock-origin\//, 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/')
      .replace(/^.*\/assets\/easylist\//, 'https://easylist.to/easylist/'),
  );
  // Ghostery's scriptlet template runs decodeURIComponent on every argument because its mirror stores them
  // URI-encoded; upstream lists don't, so encode here (a raw '%' threw URIError, a '`' broke the template).
  CosmeticFilter.prototype.getScript = function (this: CosmeticFilter, getScriptlet) {
    const parsed = this.parseScript();
    let script = parsed && getScriptlet(parsed.name);
    if (!parsed || script === undefined) return undefined;
    parsed.args.forEach((arg, i) => {
      script = script!.replace(`{{${i + 1}}}`, () => encodeURIComponent(arg)); // safe inside the template's `...`
    });
    return script;
  };
  // YouTube's fixes (uBO quick-fixes, "Expires: 8 hours") change daily, so a cache older than a day is refreshed
  // (the lists are downloaded when the read fails); offline, the stale cache is still better than no blocking.
  const MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1000;
  // net.fetch (Chromium's network stack), not Node's fetch: undici's parser can throw an uncaught
  // AssertionError (assert(!this.paused)) when a list download's socket ends mid-stream.
  // Ghostery reads any answer as a list: a 404 or rate-limit page must fail the build instead of being cached.
  // A stalled download fails, so the next tab tries again. The limit covers the body too: generous for slow connections.
  const fetchOk = (async (url: string, init?: RequestInit) => {
    const r = await net.fetch(url, { ...init, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r;
  }) as typeof fetch;
  const build = (allowStale: boolean) =>
    ElectronBlocker.fromLists(
      fetchOk,
      lists,
      {},
      {
        path: cacheFile,
        read: async (p) => {
          if (!allowStale && Date.now() - (await fs.promises.stat(p)).mtimeMs > MAX_CACHE_AGE_MS) throw new Error('stale ad block cache');
          return fs.promises.readFile(p);
        },
        // A failed cache write must not throw away the lists just downloaded: they are fetched again next time.
        write: (p, buf) => fs.promises.writeFile(p, buf).catch((err) => console.error('tabs: ad block cache not saved', err)),
      },
    );
  const loadBlocker = () =>
    (blocker ??= build(false)
      .catch(() => build(true))
      .then((b) => {
        if (smoke) b.on('request-blocked', (r) => console.log(`[tabs] blocked ${r.url.slice(0, 90)}`));
        // Scriptlets run from tab-preload.ts instead (see 'tabs:scriptlets'); Ghostery's own preload keeps the styles.
        b.getCosmeticsFilters = (o) => ElectronBlocker.prototype.getCosmeticsFilters.call(b, { ...o, getInjectionRules: false });
        engine = b;
        return b;
      })
      .catch((err) => {
        blocker = null; // retried at the next tab
        console.error('tabs: ad block lists unavailable', err);
        if (!toasted) {
          toasted = true;
          notify('error', 'Could not download the ad blocking lists. Ad blocking is off for now.');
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
  // Someone who uses tabs: load the lists now, so opening the first tab doesn't wait for a download (a day-old cache
  // is refreshed). Without saved tabs, nothing is downloaded until a tab opens.
  if (getSettings().adblock && getSettings().tabs.length) void loadBlocker();

  // Ghostery's Electron wiring runs scriptlets (uBO's YouTube fixes) too late, after an async round trip, and
  // each as its own global script, where re-declared uBO helpers break each other (Function.prototype.toString
  // recursing forever, 'JSONPath' already declared). tab-preload.ts asks here synchronously at document start
  // and runs them as one script, each in its own block.
  ipcMain.on('tabs:scriptlets', (e, url: unknown) => {
    // returnValue replies on first assignment: set it exactly once.
    if (!engine?.isBlockingEnabled(ses) || e.sender.session !== ses || typeof url !== 'string') {
      e.returnValue = '';
      return;
    }
    const { hostname, domain } = Request.fromRawDetails({ url });
    const { scripts } = ElectronBlocker.prototype.getCosmeticsFilters.call(engine, {
      url,
      hostname,
      domain,
      getBaseRules: false,
      getInjectionRules: true,
      getExtendedRules: false,
      getRulesFromHostname: true,
      getRulesFromDOM: false,
    });
    if (hostname === 'www.youtube.com') scripts.push(HIDE_YT_INTERRUPTIONS);
    e.returnValue = scripts.map((s) => `try {\n${s}\n} catch (err) { console.error('ad block scriptlet failed', err); }`).join('\n');
  });
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'tab-preload.js') });

  // --- Tabs --------------------------------------------------------------------------------------------
  // A tab can close while a message for it is in flight: one-way messages ignore unknown ids.
  // A page that calls window.close() destroys its webContents while the tab stays listed (the user closes it): skip it.
  const find = (id: unknown): Tab | undefined => {
    const t = typeof id === 'number' ? tabs.get(id) : undefined;
    return t && !t.view.webContents.isDestroyed() ? t : undefined;
  };
  const get = (id: unknown): Tab => {
    const t = find(id);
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
    if (!t.view.webContents.isDestroyed()) t.view.webContents.close();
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
    view.setBorderRadius(VIEW_RADIUS);
    view.setBounds(bounds);
    view.setVisible(false);
    win.contentView.addChildView(view);
    if (smoke) {
      wc.setAudioMuted(true); // test tabs never reach the speakers, captured or not
      wc.on('console-message', (e) => {
        if (e.level === 'error') console.log(`[tab ${id}:error] ${e.message.slice(0, 200)}`);
      });
      wc.on('did-start-navigation', (e) =>
        console.log(
          `[tab ${id}:nav] ${e.isSameDocument ? 'in-page' : 'document'}${e.isMainFrame ? '' : ' (subframe)'} ${e.url.slice(0, 90)}`,
        ),
      );
      wc.on('render-process-gone', (_e, d) => console.log(`[tab ${id}:gone] ${d.reason}`));
    }

    const update = () => {
      if (!wc.isDestroyed()) send('tabs:updated', snapshot(id, t));
    };
    for (const ev of ['did-start-loading', 'did-stop-loading', 'did-navigate-in-page', 'page-title-updated'] as const)
      wc.on(ev as 'did-start-loading', update);
    wc.on('did-navigate', () => {
      t.favicon = null;
      update();
    });
    wc.on('page-favicon-updated', (_e, icons) => {
      t.favicon = icons.find((i) => /^https?:/i.test(i)) ?? null;
      update();
    });
    wc.on('media-started-playing', () => send('tabs:media', { id, playing: true }));
    wc.on('media-paused', () => send('tabs:media', { id, playing: false }));
    wc.once('did-finish-load', () => {
      t.opened = true;
      tabEvents.emit('opened', id);
    });
    wc.setWindowOpenHandler(({ url: target }) => {
      // Only the tab on screen: a background page (an ad, a player) must not open and focus tabs by itself.
      if (view.getVisible() && /^https?:\/\//i.test(target)) send('tabs:open-request', { url: target });
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, target) => {
      if (!/^https?:/i.test(target)) e.preventDefault();
    });
    // HTML fullscreen (YouTube's button): the view covers the whole window until it ends.
    wc.on('enter-html-full-screen', () => {
      t.fullscreen = true;
      const { width, height } = win.getContentBounds();
      view.setBorderRadius(0);
      view.setBounds({ x: 0, y: 0, width, height });
    });
    wc.on('leave-html-full-screen', () => {
      t.fullscreen = false;
      view.setBorderRadius(VIEW_RADIUS);
      view.setBounds(t.bounds);
    });

    void wc.loadURL(url).catch(() => undefined); // aborted/failed loads show Chromium's error page
    return snapshot(id, t);
  }

  handle('tabs:create', async (_e, url: unknown, bounds: Bounds) => {
    const href = httpUrl(url);
    // Off: no list download; turning it on later applies it through the settings listener.
    // ponytail: waits up to 10 s for the lists, then opens the tab unblocked; blocking starts once they arrive.
    if (getSettings().adblock) await Promise.race([applyAdblock(), new Promise((r) => setTimeout(r, 10_000))]);
    return createTab(href, toBounds(bounds));
  });
  listen('tabs:close', (_e, id: unknown) => closeTab(id as number));
  listen('tabs:show', (_e, id: unknown, bounds: Bounds) => {
    const t = find(id);
    if (!t) return;
    for (const other of tabs.values()) if (other !== t) other.view.setVisible(false);
    t.bounds = toBounds(bounds);
    if (!t.fullscreen) t.view.setBounds(t.bounds);
    t.view.setVisible(true);
  });
  listen('tabs:hide-all', () => {
    for (const t of tabs.values()) t.view.setVisible(false);
  });
  listen('tabs:navigate', (_e, id: unknown, url: unknown) => {
    const t = find(id);
    let href: string;
    try {
      href = httpUrl(url);
    } catch {
      return; // the renderer only sends http(s); anything else is dropped, not a main-process crash
    }
    void t?.view.webContents.loadURL(href).catch(() => undefined);
  });
  listen('tabs:back', (_e, id: unknown) => find(id)?.view.webContents.navigationHistory.goBack());
  listen('tabs:forward', (_e, id: unknown) => find(id)?.view.webContents.navigationHistory.goForward());
  listen('tabs:reload', (_e, id: unknown) => find(id)?.view.webContents.reload());
  listen('tabs:stop', (_e, id: unknown) => find(id)?.view.webContents.stop());
  // Cookies, site storage and cache of the browser session (the app's own data and the ad block lists are untouched).
  // Open tabs reload so sites see the cleared state right away.
  handle('tabs:clear-data', async () => {
    await ses.clearStorageData();
    await ses.clearCache();
    for (const t of tabs.values()) if (!t.view.webContents.isDestroyed()) t.view.webContents.reload();
  });

  win.on('closed', () => {
    for (const id of [...tabs.keys()]) closeTab(id);
  });
  // The renderer crashed (main.ts reloads it) and restores its tabs from the settings: these views would be orphans,
  // invisible but still heard through the mixer.
  win.webContents.on('render-process-gone', () => {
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
