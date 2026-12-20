import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // In production the backend serves this app at https://your-domain/admin/
  base: '/admin/',
  server: {
    port: 5173,
    // In development, forward API calls to the backend so cookies and URLs work the same.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
