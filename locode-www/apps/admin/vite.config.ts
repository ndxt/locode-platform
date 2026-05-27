import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    global: 'globalThis',
  },
  optimizeDeps: {
    include: ['sockjs-client', '@stomp/stompjs'],
    exclude: ['monaco-editor'],
  },
  base: mode === 'cloud' ? '/locode/v2' : mode === 'production' || mode === 'testline' ? '/' : '',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 8080,
    proxy: {
      '/apis/ws/info': {
        target: 'http://192.168.133.23:8080',
        ws: true,
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace('/apis/ws/info', '/apis/ws'),
      },
      '/apis/ws': {
        target: 'http://192.168.133.23:8080',
        ws: true,
        changeOrigin: true,
      },
      '/apis': {
        // target: 'http://192.168.134.250:30659',
        target: 'http://192.168.133.23:8080', // 杨
        // target: 'http://192.168.137.10:8888', // zk
        rewrite: (path) => path.replace(/^\/apis\/locode/, '/apis'),
        changeOrigin: true,
      },
    },
  },
}));
