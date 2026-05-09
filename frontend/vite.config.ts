import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'x-trajectory.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        manifest: {
          name: 'Trajectory — Аналитика рынка Data Science',
          short_name: 'Trajectory',
          description: 'AI-платформа аналитики рынка труда Data Science. Вакансии, зарплаты, навыки, рекомендации.',
          theme_color: '#2563eb',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'portrait-primary',
          scope: '/',
          start_url: '/',
          lang: 'ru',
          dir: 'ltr',
          categories: ['business', 'productivity', 'education'],
          icons: [
            {
              src: 'x-trajectory.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: 'x-trajectory.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
          ],
          screenshots: [],
          shortcuts: [
            {
              name: 'Дашборд',
              short_name: 'Дашборд',
              url: '/dashboard',
              icons: [{ src: 'x-trajectory.svg', sizes: 'any', type: 'image/svg+xml' }],
            },
            {
              name: 'Вакансии',
              short_name: 'Вакансии',
              url: '/vacancies',
              icons: [{ src: 'x-trajectory.svg', sizes: 'any', type: 'image/svg+xml' }],
            },
            {
              name: 'Аналитика',
              short_name: 'Аналитика',
              url: '/analytics',
              icons: [{ src: 'x-trajectory.svg', sizes: 'any', type: 'image/svg+xml' }],
            },
            {
              name: 'AI-чат',
              short_name: 'Чат',
              url: '/chat',
              icons: [{ src: 'x-trajectory.svg', sizes: 'any', type: 'image/svg+xml' }],
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,wasm}'],
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        },
      }),
    ],
    define: {},
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        '/api/ws': {
          target: 'http://localhost:8000',
          changeOrigin: true,
          ws: true,
        },
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
      },
    },
  };
});
