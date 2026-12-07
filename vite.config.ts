import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/borderin/',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Fișierele OCR sunt mari: se descarcă la prima scanare, nu la instalare.
        globIgnores: ['tesseract/**', 'localitati.json'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('/localitati.json'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'localitati', expiration: { maxEntries: 2 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/tesseract/'),
            handler: 'CacheFirst',
            options: { cacheName: 'ocr', expiration: { maxEntries: 10 } },
          },
        ],
      },
      manifest: {
        name: 'Borderin',
        short_name: 'Borderin',
        lang: 'ro',
        display: 'standalone',
        background_color: '#053768',
        theme_color: '#053768',
        // „Distribuie" din WhatsApp către Borderin: textul ajunge în ecranul „Cursă nouă".
        share_target: { action: '/borderin/', method: 'GET', params: { title: 'title', text: 'text' } },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
