import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

const PREFIXES = ['app:', 'settings:', 'store:', 'library:', 'tabs:', 'mixer:', 'discord:'];

function check(channel: string): void {
  if (typeof channel !== 'string' || !PREFIXES.some((p) => channel.startsWith(p))) {
    throw new Error(`Echo: IPC channel not allowed: ${channel}`);
  }
}

contextBridge.exposeInMainWorld('echo', {
  invoke: (channel: string, ...args: unknown[]) => (check(channel), ipcRenderer.invoke(channel, ...args)),
  send: (channel: string, ...args: unknown[]) => (check(channel), ipcRenderer.send(channel, ...args)),
  on: (channel: string, listener: (...args: unknown[]) => void) => {
    check(channel);
    const wrapped = (_e: IpcRendererEvent, ...args: unknown[]) => listener(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  },
  platform: process.platform,
});
