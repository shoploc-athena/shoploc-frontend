import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Génère le service worker Workbox pour le mode hors ligne
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Ne jamais mettre les appels API en cache
        navigateFallbackDenylist: [/^\/api/],
        // The admin area is loaded on demand: the service worker must not download it for customers
        globIgnores: ['**/AdminArea-*'],
      },
      manifest: {
        name: 'ShopLoc',
        short_name: 'ShopLoc',
        display: 'standalone',
        theme_color: '#ffffff',
      },
    }),
  ],
  server: {
    proxy: {
      '/api/users': 'http://localhost:8081',
      '/api': 'http://localhost:8080',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],   // lcov = fichier lu par Sonar
      include: ['src/**'],
      exclude: ['src/main.jsx', '**/*.css'],
    },
  },
});