/** Shape of `window.launcher`, shared by preload and the UI. */
export interface LauncherApi {
  platform: string;
}

declare global {
  interface Window {
    launcher: LauncherApi;
  }
}
