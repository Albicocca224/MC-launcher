/**
 * Shape of `window.launcher`, shared by the main process, preload and the UI.
 * When a call fails, its promise rejects with a LocalizedText, not an Error.
 */
import type { Language, LocalizedText } from '../i18n';

export interface Profile {
  username: string;
  uuid: string;
}

export type GameStatus =
  | { state: 'idle' }
  | { state: 'installing'; message: LocalizedText; fraction: number }
  | { state: 'running' }
  | { state: 'error'; message: LocalizedText };

export interface LauncherSettings {
  ramMb: number;
  minRamMb: number;
  maxRamMb: number;
  language: Language;
  /** Launcher version, e.g. "1.0.0". */
  version: string;
}

export type UpdateStatus =
  | { state: 'none' }
  | { state: 'downloading'; version: string }
  | { state: 'ready'; version: string };

export interface LauncherApi {
  /** Restores the saved login (refreshing the token), or null if the player must log in. */
  getSession(): Promise<Profile | null>;
  login(username: string, password: string): Promise<Profile>;
  /** Creates an account with an invite code, then logs in. */
  register(username: string, password: string, inviteCode: string): Promise<Profile>;
  logout(): Promise<void>;
  /** Installs/updates everything and starts the game. Progress arrives via onStatus. */
  play(): Promise<void>;
  /** Subscribes to game status updates. Returns an unsubscribe function. */
  onStatus(callback: (status: GameStatus) => void): () => void;
  getSettings(): Promise<LauncherSettings>;
  setRam(ramMb: number): Promise<number>;
  setLanguage(language: Language): Promise<void>;
  openGameFolder(): Promise<void>;
  openDiscord(): Promise<void>;
  /** Subscribes to launcher self-update news. Returns an unsubscribe function. */
  onUpdate(callback: (status: UpdateStatus) => void): () => void;
  /** Restarts the launcher to install a downloaded update. */
  installUpdate(): Promise<void>;
}

declare global {
  interface Window {
    launcher: LauncherApi;
  }
}
