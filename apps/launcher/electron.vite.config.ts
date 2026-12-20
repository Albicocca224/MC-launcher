import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// electron-vite builds three parts:
//  - main:     the Node.js process that creates windows and launches Minecraft
//  - preload:  a small bridge that exposes safe functions to the UI
//  - renderer: the React UI shown in the window
//
// All npm packages are bundled into the output (externalizeDeps: false), so the packaged
// app needs no node_modules folder. That keeps the installer small and simple.
export default defineConfig({
  main: { build: { externalizeDeps: false } },
  preload: { build: { externalizeDeps: false } },
  renderer: {
    plugins: [react()],
  },
});
