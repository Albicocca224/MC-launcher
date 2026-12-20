import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

import type { UpdateStatus } from '../preload/api';

/**
 * Checks GitHub Releases for a newer launcher on start-up and downloads it in the background.
 * When ready, the UI shows a "Restart to update" button; otherwise it installs on next quit.
 * Only runs in the installed app, not in development.
 */
export function startAutoUpdate(onStatus: (status: UpdateStatus) => void): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (info) =>
    onStatus({ state: 'downloading', version: info.version }),
  );
  autoUpdater.on('update-downloaded', (info) =>
    onStatus({ state: 'ready', version: info.version }),
  );
  autoUpdater.on('error', (err) => console.error('Auto-update failed:', err));
  void autoUpdater.checkForUpdates().catch((err) => console.error('Update check failed:', err));
}

export function installUpdateNow(): void {
  autoUpdater.quitAndInstall();
}
