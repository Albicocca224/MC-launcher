import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development, forward API calls to the backend so we avoid CORS issues.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
