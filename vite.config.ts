import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    const explicitViteSupabaseUrl = (env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
    const fallbackSupabaseUrl = (env.SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const resolvedSupabaseUrl = explicitViteSupabaseUrl || fallbackSupabaseUrl;

    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        hmr: false,
        ws: false,
      },
      ...(explicitViteSupabaseUrl || !resolvedSupabaseUrl
        ? {}
        : {
            define: {
              'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(resolvedSupabaseUrl),
            },
          }),
      plugins: [
        react(),
        VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'sw-push.js'],
          manifest: {
            id: '/',
            name: 'Seminario Bíblico Logos',
            short_name: 'Logos SBL',
            description: 'Portal académico integral del Seminario Bíblico Logos: clases, notas, asistencia QR, biblioteca y comunidad.',
            theme_color: '#0a3352',
            background_color: '#040c18',
            display: 'standalone',
            start_url: '/',
            scope: '/',
            lang: 'es-CL',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any',
              },
              {
                src: '/pwa-512x512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any',
              },
              {
                src: '/pwa-maskable-512x512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
              },
            ],
          },
          workbox: {
            cleanupOutdatedCaches: true,
            importScripts: ['/sw-push.js'],
            maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
            globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
            globIgnores: ['**/vendor-xlsx-*.js', '**/vendor-pdf-*.js', '**/vendor-charts-*.js', '**/assets/aistudio/*.png'],
            navigateFallbackDenylist: [/^\/api\//, /^\/ws\//],
            runtimeCaching: [
              {
                urlPattern: /\/assets\/(?:vendor-(?:xlsx|pdf|charts)-.*\.js|aistudio\/.*\.png)$/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'sbl-heavy-tools-cache',
                  expiration: {
                    maxEntries: 20,
                    maxAgeSeconds: 60 * 60 * 24 * 30,
                  },
                  cacheableResponse: {
                    statuses: [0, 200],
                  },
                },
              },
              {
                urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'google-fonts-cache',
                  expiration: {
                    maxEntries: 10,
                    maxAgeSeconds: 60 * 60 * 24 * 365,
                  },
                  cacheableResponse: {
                    statuses: [0, 200],
                  },
                },
              },
              {
                urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'gstatic-fonts-cache',
                  expiration: {
                    maxEntries: 10,
                    maxAgeSeconds: 60 * 60 * 24 * 365,
                  },
                  cacheableResponse: {
                    statuses: [0, 200],
                  },
                },
              },
            ],
          },
          devOptions: {
            enabled: false,
            type: 'module',
          },
        }),
      ],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        chunkSizeWarningLimit: 600,
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules')) {
                if (id.includes('xlsx')) {
                  return 'vendor-xlsx';
                }
                if (id.includes('jspdf') || id.includes('jspdf-autotable') || id.includes('html2canvas') || id.includes('dompurify') || id.includes('canvg')) {
                  return 'vendor-pdf';
                }
                if (id.includes('recharts') || id.includes('d3-')) {
                  return 'vendor-charts';
                }
                if (id.includes('@supabase')) {
                  return 'vendor-supabase';
                }
                if (id.includes('lucide-react')) {
                  return 'vendor-icons';
                }
                if (id.includes('framer-motion') || id.includes('motion')) {
                  return 'vendor-motion';
                }
                if (id.includes('react') || id.includes('react-dom')) {
                  return 'vendor-react';
                }
              }
            }
          }
        }
      }
    };
});
