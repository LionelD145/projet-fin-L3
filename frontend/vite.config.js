import { defineConfig } from 'vite';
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
  },
});
