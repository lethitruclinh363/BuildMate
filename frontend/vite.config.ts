import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function excludeE2EAuthPlugin() {
  return {
    name: 'exclude-e2e-auth-from-build',
    closeBundle() {
      const distE2E = path.resolve(fileURLToPath(new URL('.', import.meta.url)), 'dist/e2e-auth.html');
      if (fs.existsSync(distE2E)) {
        fs.unlinkSync(distE2E);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const isTest = mode === 'test' || process.argv.includes('5176') || process.argv.some(arg => String(arg).includes('5176'));
  const effectiveMode = isTest ? 'test' : mode;
  const env = loadEnv(effectiveMode, process.cwd(), '');
  const defaultTarget = isTest ? 'http://127.0.0.1:5055' : 'http://localhost:5000';
  const proxyTarget = env.VITE_PROXY_TARGET || env.BACKEND_URL || (env.VITE_API_URL && !env.VITE_API_URL.startsWith('/') ? new URL(env.VITE_API_URL).origin : defaultTarget);

  return {
    plugins: [react(), excludeE2EAuthPlugin()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@buildmate/shared': fileURLToPath(new URL('../shared', import.meta.url)),
      },
    },

    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,

      // Chỉ cho phép hostname thuộc miền Ngrok
      allowedHosts: [
        'juggle-could-lived.ngrok-free.dev'
      ],

      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/uploads': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/socket.io': {
          target: proxyTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },

    preview: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      allowedHosts: [
        'juggle-could-lived.ngrok-free.dev'
      ],
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/uploads': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/socket.io': {
          target: proxyTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },

    build: {
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('@vietmap/vietmap-gl-js')) return 'vendor-vietmap';
              if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
              if (id.includes('framer-motion')) return 'vendor-motion';
              if (id.includes('lucide-react')) return 'vendor-icons';
              if (id.includes('i18next')) return 'vendor-i18n';
              if (id.includes('react') || id.includes('zustand') || id.includes('axios')) return 'vendor-framework';
            }
          },
        },
      },
    },

  };
});
