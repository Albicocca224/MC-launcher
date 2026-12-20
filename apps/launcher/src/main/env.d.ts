/**
 * Values electron-vite reads from apps/launcher/.env.development when running `pnpm dev:launcher`.
 * They are NOT used in the built app, which always uses launcher.config.ts.
 */
interface ImportMetaEnv {
  readonly MAIN_VITE_BACKEND_URL?: string;
  readonly MAIN_VITE_SERVER_ADDRESS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
