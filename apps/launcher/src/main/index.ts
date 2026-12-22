import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron';
import { launcherConfig } from '../../launcher.config';
import { detectLanguage, type Language } from '../i18n';
import type { GameStatus, Profile } from '../preload/api';
import { AuthClient, AuthError, SessionStore, type StoredSession } from './auth';
import { toLocalizedText, UserError } from './errors';
import { installGame } from './game/install';
import { startGame } from './game/launch';
import { fetchManifest, syncModpack } from './game/modpack';
import { currentPlatform } from './game/types';
import { installUpdateNow, startAutoUpdate } from './updater';
import { loadSettings, maxRamMb, MIN_RAM_MB, updateSettings } from './settings';

// ---- Paths (on Windows: %APPDATA%\<app name>\...) ----
const dataDir = app.getPath('userData');
const gameDir = join(dataDir, 'instance'); // mods, config, saves, screenshots...
const settingsFile = join(dataDir, 'settings.json');

// In `pnpm dev:launcher`, .env.development can point the launcher at your local backend/server.
const backendUrl = import.meta.env.MAIN_VITE_BACKEND_URL || launcherConfig.backendUrl;
const serverAddress = import.meta.env.MAIN_VITE_SERVER_ADDRESS || launcherConfig.serverAddress;

const auth = new AuthClient(backendUrl);
const sessions = new SessionStore(join(dataDir, 'session.dat'), {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encrypt: (text) => safeStorage.encryptString(text),
  decrypt: (data) => safeStorage.decryptString(data),
});

let session: StoredSession | null = null;
let gameRunning = false;
let mainWindow: BrowserWindow | null = null;

const toProfile = (s: StoredSession): Profile => ({ username: s.username, uuid: s.uuid });

function sendStatus(status: GameStatus) {
  mainWindow?.webContents.send('game:status', status);
}

/** Registers an IPC handler that returns { ok, value } or { ok: false, error }. */
function handle(channel: string, fn: (...args: never[]) => unknown) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { ok: true, value: await (fn as (...a: unknown[]) => unknown)(...args) };
    } catch (err) {
      console.error(`[${channel}]`, err);
      return { ok: false, error: toLocalizedText(err) };
    }
  });
}

// ---- Account ----

handle('auth:session', async () => {
  const saved = session ?? (await sessions.load());
  if (!saved) return null;
  try {
    await auth.validate(saved);
    session = saved;
  } catch (err) {
    if (err instanceof AuthError && err.rejected) {
      await sessions.clear(); // token expired or player banned: log in again
      session = null;
      return null;
    }
    session = saved; // offline: keep the old session, Play will retry
  }
  return toProfile(session);
});

handle('auth:login', async (username: string, password: string) => {
  session = await auth.login(username, password);
  await sessions.save(session);
  return toProfile(session);
});

handle('auth:register', async (username: string, password: string, inviteCode: string) => {
  await auth.register(username, password, inviteCode);
  session = await auth.login(username, password);
  await sessions.save(session);
  return toProfile(session);
});

handle('auth:logout', async () => {
  if (session) await auth.logout(session);
  session = null;
  await sessions.clear();
});

// ---- Settings ----

handle('settings:get', async () => {
  const { ramMb, language } = await loadSettings(settingsFile);
  return {
    ramMb,
    minRamMb: MIN_RAM_MB,
    maxRamMb: maxRamMb(),
    language: language ?? detectLanguage(app.getPreferredSystemLanguages()),
    version: app.getVersion(),
  };
});

handle('settings:setRam', async (ramMb: number) => {
  return (await updateSettings(settingsFile, { ramMb })).ramMb;
});

handle('settings:setLanguage', async (language: Language) => {
  await updateSettings(settingsFile, { language });
});

// ---- Game ----

handle('game:play', async () => {
  if (gameRunning) throw new UserError('error.alreadyRunning');
  if (!session) throw new UserError('error.notLoggedIn');
  gameRunning = true;
  try {
    // A fresh token every launch, so a stolen old one is useless.
    session = await auth.refresh(session);
    await sessions.save(session);

    const settings = await loadSettings(settingsFile);
    const platform = currentPlatform();
    sendStatus({
      state: 'installing',
      message: { key: 'progress.checkingUpdates' },
      fraction: 0,
    });
    const manifest = await fetchManifest(backendUrl);
    const game = await installGame({
      dataDir,
      mcVersion: manifest.minecraftVersion,
      loaderVersion: manifest.fabricLoaderVersion,
      platform,
      onProgress: (p) => sendStatus({ state: 'installing', ...p }),
    });

    const removed = await syncModpack(manifest, gameDir, {
      onProgress: (p) =>
        sendStatus({
          state: 'installing',
          message: {
            key: 'progress.updatingModpack',
            params: { done: p.doneFiles, total: p.totalFiles },
          },
          fraction: p.totalFiles ? p.doneFiles / p.totalFiles : 1,
        }),
    });
    if (removed.length > 0) console.log('Removed files not in the modpack:', removed);

    // Let the server know we launched with this modpack version (checked by the guard mod).
    await auth.recordLaunch(session, manifest.version);

    sendStatus({ state: 'installing', message: { key: 'progress.starting' }, fraction: 1 });
    const child = await startGame({
      game,
      gameDir,
      yggdrasilUrl: `${backendUrl}/api/yggdrasil`,
      session,
      ramMb: settings.ramMb,
      serverAddress,
      platform,
      launcherName: 'mc-launcher',
      launcherVersion: app.getVersion(),
    });
    sendStatus({ state: 'running' });
    mainWindow?.minimize();

    child.on('exit', (code) => {
      gameRunning = false;
      mainWindow?.restore();
      sendStatus(
        code === 0 || code === null
          ? { state: 'idle' }
          : {
              state: 'error',
              message: { key: 'error.gameCrashed', params: { code } },
            },
      );
    });
  } catch (err) {
    gameRunning = false;
    let message = toLocalizedText(err);
    if (err instanceof AuthError && err.rejected) {
      // Expired, password reset or banned. Logging in again shows the exact reason.
      session = null;
      await sessions.clear();
      message = { key: 'error.sessionExpired' };
    }
    sendStatus({ state: 'error', message });
    throw err;
  }
});

handle('shell:gameFolder', async () => {
  await mkdir(gameDir, { recursive: true });
  await shell.openPath(gameDir);
});

handle('shell:discord', () => shell.openExternal(launcherConfig.discordUrl));

handle('update:install', () => {
  if (gameRunning) throw new UserError('error.closeGameFirst');
  installUpdateNow();
});

// ---- Window ----

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 600,
    useContentSize: true,
    resizable: false,
    backgroundColor: '#1d2140',
    // The UI draws its own title bar (see TitleBar.tsx); Windows adds the buttons on top of it.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#1d2140', symbolColor: '#fdf8e7', height: 29 },
    autoHideMenuBar: true,
    title: launcherConfig.serverName,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Security: the UI cannot use Node.js directly, only what preload exposes.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Never open other windows from the UI; send https links to the real browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // The window only ever shows our own UI; never let it navigate to another page.
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // In dev, electron-vite serves the UI with hot reload; in production we load the built file.
  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

// Only one launcher at a time; a second start focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  void app.whenReady().then(() => {
    createWindow();
    startAutoUpdate((status) => mainWindow?.webContents.send('update:status', status));
  });
  app.on('window-all-closed', () => app.quit());
}
