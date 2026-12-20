import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// electron-vite builds three parts:
//  - main:     the Node.js process that creates windows and launches Minecraft
//  - preload:  a small bridge that exposes safe functions to the UI
//  - renderer: the React UI shown in the window
export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()],
  },
});
