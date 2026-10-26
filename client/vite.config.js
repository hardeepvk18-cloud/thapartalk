import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev, Vite proxies API and image requests to the Express server so the session cookie
// stays same-origin. In production Express serves the built files itself.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Fail loudly instead of quietly moving to 5174 when an old dev server is still running.
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
    },
  },
});
