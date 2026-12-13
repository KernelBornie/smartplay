import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'backgrounds/*.jpg'],
      manifest: {
        id: '/',
        name: 'SmartPlay Music',
        short_name: 'SmartPlay',
        description: 'Stream, download, and play Zambian and global music 100% offline.',
        theme_color: '#0a0a0a',
        background_color: '#0a0a0a',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        prefer_related_applications: false,
        categories: ['music', 'entertainment', 'audio'],
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ],
        shortcuts: [
          {
            name: 'My Library',
            short_name: 'Library',
            description: 'Open your downloaded and saved songs',
            url: '/library',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }]
          }
        ]
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,webp,woff,woff2,json,mp3,wav,ogg,m4a}'],
        maximumFileSizeToCacheInBytes: 25 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/auth\//,
          /^\/admin\/(dashboard|songs|users|stats|activity-logs|settings|public-settings|approve-song|approve-songs|approve-all-pending|reject-song|reject-songs|delete-songs|promote-me)/,
          /^\/uploads\//,
          /^\/stream\//,
          /^\/ws\//,
          /^\/assets\/aistudio\//,
          /^\/public\//
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              ((url.pathname.startsWith('/api/music/songs') &&
                !url.pathname.includes('/stream/') &&
                !url.pathname.includes('/download/')) ||
                url.pathname.startsWith('/api/podcasts')),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'smartplay-api-songs',
              networkTimeoutSeconds: 2,
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: ({ url }) =>
              url.pathname === '/api/subscriptions/config' ||
              url.pathname === '/auth/plans' ||
              url.pathname === '/auth/profile' ||
              url.pathname === '/admin/public-settings' ||
              url.pathname === '/admin/dashboard',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'smartplay-api-config',
              networkTimeoutSeconds: 2,
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/music/songs/stream/') ||
              url.pathname.startsWith('/assets/aistudio/') ||
              url.pathname.startsWith('/public/assets/aistudio/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'smartplay-audio-cache',
              rangeRequests: true,
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200, 206]
              }
            }
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/uploads/') ||
              url.pathname.startsWith('/backgrounds/') ||
              url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'smartplay-uploads-cache',
              rangeRequests: true,
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 60 * 60 * 24 * 90
              },
              cacheableResponse: {
                statuses: [0, 200, 206]
              }
            }
          }
        ]
      },
      devOptions: {
        enabled: true,
        type: 'module'
      }
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true
  }
});