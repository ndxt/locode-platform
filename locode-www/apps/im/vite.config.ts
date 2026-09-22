import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    global: 'globalThis',
    'import.meta.env.VITE_LOCODE_API_PREFIX': JSON.stringify('/apis/locode'),
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'antd'],
    alias: {
      '@shenbi/schema': fileURLToPath(
        new URL('../../packages/schema/types/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    port: 5180,
    strictPort: false,
    proxy: {
      '/api/agent': {
        target: process.env.WEB_API_ORIGIN || 'http://127.0.0.1:3100',
        changeOrigin: true,
        ws: true,
      },
      '/apis/locode': {
        target: process.env.LOCODE_API_TARGET || 'http://127.0.0.1:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/apis\/locode/, '/apis'),
      },
      '/apis': {
        target: process.env.LOCODE_API_TARGET || 'http://127.0.0.1:8080',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  appType: 'spa',
});
