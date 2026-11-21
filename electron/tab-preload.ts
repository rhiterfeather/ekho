// Browser tabs, every frame, at document start (session preload, sandboxed): runs the ad blocker's scriptlets
// in the page's main world before any page script, the way uBlock Origin does (see 'tabs:scriptlets' in
// tabs.ts). Styles and DOM-based cosmetic rules stay with @ghostery/adblocker-electron's own preload.
import { ipcRenderer, webFrame } from 'electron';

if (/^https?:/.test(location.href)) {
  // Both synchronous on purpose: anything async lands after the page's first scripts (YouTube's player config).
  // webFrame.executeJavaScript runs right away in the main world and is exempt from the page's CSP/Trusted Types.
  const code: unknown = ipcRenderer.sendSync('tabs:scriptlets', location.href);
  if (typeof code === 'string' && code) void webFrame.executeJavaScript(code);
}
