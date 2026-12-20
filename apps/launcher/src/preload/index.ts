import { contextBridge } from 'electron';
import type { LauncherApi } from './api';

// The only functions the UI is allowed to call. More are added in later steps.
const api: LauncherApi = {
  platform: process.platform,
};

contextBridge.exposeInMainWorld('launcher', api);
