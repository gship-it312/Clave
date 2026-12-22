import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'Clave — Piano Practice Studio',
          short_name: 'Clave',
          description: 'Open-source minimalist piano learning studio with USB MIDI support, real-time feedback, performance metrics, and offline practice.',
          theme_color: '#0B0E14',
          background_color: '#0B0E14',
          display: 'standalone',
          start_url: '/',
          scope: '/',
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
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,mp3}'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 50,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 45,
              },
              {
                name: 'data-repertoire',
                test: /src[\\/]data[\\/]/,
                priority: 40,
              },
              {
                name: 'learning-curriculum',
                test: /src[\\/]learning[\\/](curriculum|skillCatalog|skillCapability|stageProgression)/,
                priority: 36,
              },
              {
                name: 'composition-analyzers',
                test: /src[\\/]compositionIntelligence[\\/]analyzers[\\/]/,
                priority: 35,
              },
              {
                name: 'composition-intel',
                test: /src[\\/]compositionIntelligence[\\/]/,
                priority: 30,
              },
              {
                name: 'i18n-catalogs',
                test: /src[\\/]i18n[\\/]/,
                priority: 30,
              },
              {
                name: 'music-utils',
                test: /src[\\/](musicModel|utils)[\\/]/,
                priority: 25,
              },
              {
                name: 'storage-core',
                test: /src[\\/]storage[\\/]/,
                priority: 25,
              },
              {
                name: 'learning-exercises',
                test: /src[\\/]learning[\\/]exercise[\\/]/,
                priority: 20,
              },
              {
                name: 'learning-core',
                test: /src[\\/]learning[\\/]/,
                priority: 15,
              },
              {
                name: 'exercise-views',
                test: /src[\\/]components[\\/].*ExerciseView\.tsx$/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      cors: true,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      ...(process.env.ALLOW_PREVIEW_HOSTS === 'true'
        ? {
            cors: true,
            allowedHosts: true as const,
          }
        : {}),
    },
  };
});
