/*import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En développement, les appels "/api/..." sont redirigés vers le backend (port 4000).
// Le navigateur croit parler à un seul serveur : pas de problème de cookies ni de CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: false },
    
    },
    allowedHosts: true,
  },
});
*/


import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,

    allowedHosts: [
      '.trycloudflare.com'
    ],

    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
        secure: false
      }
    }
  }
});
