/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script', // external registerSW.js, CSP forbids inline scripts
      includeManifestIcons: false, // already matched by globPatterns
      manifest: {
        name: 'BreathSafe',
        short_name: 'BreathSafe',
        description: 'Pantau PM2.5 selama shift. Bukan alat medis.',
        lang: 'id',
        start_url: '/',
        display: 'standalone',
        theme_color: '#F5F8F7',
        background_color: '#F5F8F7',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 'autoUpdate' only sets these itself when injectRegister is 'auto'. Without them a new
        // version waits until every tab is closed. No forced reload: that would end a running shift.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/api\//], // never hijack the OAuth callback
        globPatterns: ['**/*.{js,css,html,png,webp}', '**/inter-latin*.woff2'],
      },
    }),
  ],
  build: {
    cssTarget: 'chrome123', // keep light-dark() native
    assetsInlineLimit: 0, // CSP font-src 'self' forbids data: fonts
  },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:3000' } },
  test: { environment: 'jsdom', setupFiles: './src/test-setup.ts' },
});
