import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { LocalizedText } from '../i18n';
import type { GameStatus, LauncherApi, UpdateStatus } from './api';

/**
 * Calls a main-process handler. Handlers return { ok, value } or { ok: false, error }
 * so the UI gets a text it can translate instead of Electron's long wrapped message.
 * We throw the plain object because custom fields on an Error are lost on the way to the UI.
 */
async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as
    { ok: true; value: T } | { ok: false; error: LocalizedText };
  if (!result.ok) throw result.error;
  return result.value;
}

// The only functions the UI is allowed to call.
const api: LauncherApi = {
  getSession: () => invoke('auth:session'),
  login: (username, password) => invoke('auth:login', username, password),
  register: (username, password, inviteCode) =>
    invoke('auth:register', username, password, inviteCode),
  logout: () => invoke('auth:logout'),
  play: () => invoke('game:play'),
  onStatus: (callback) => {
    const listener = (_e: IpcRendererEvent, status: GameStatus) => callback(status);
    ipcRenderer.on('game:status', listener);
    return () => ipcRenderer.removeListener('game:status', listener);
  },
  getSettings: () => invoke('settings:get'),
  setRam: (ramMb) => invoke('settings:setRam', ramMb),
  setLanguage: (language) => invoke('settings:setLanguage', language),
  openGameFolder: () => invoke('shell:gameFolder'),
  openDiscord: () => invoke('shell:discord'),
  onUpdate: (callback) => {
    const listener = (_e: IpcRendererEvent, status: UpdateStatus) => callback(status);
    ipcRenderer.on('update:status', listener);
    return () => ipcRenderer.removeListener('update:status', listener);
  },
  installUpdate: () => invoke('update:install'),
};

contextBridge.exposeInMainWorld('launcher', api);
