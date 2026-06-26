import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// const target = process.env.TARGET || 'http://192.168.137.10:8080';
// const target = process.env.TARGET || 'http://192.168.133.23:8080';
// const target = process.env.TARGET || 'http://192.168.134.250:30659';
const target = process.env.TARGET || 'https://cloud.centit.com/locode/v2';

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
      '@shenbi/expression-tools': path.resolve(
        __dirname,
        '../../packages/expression-tools/src/index.ts',
      ),
      '@shenbi/formula-tools': path.resolve(__dirname, '../../packages/formula-tools/src/index.ts'),
      '@shenbi/monaco-tools': path.resolve(__dirname, '../../packages/monaco-tools/src/index.ts'),
      '@shenbi/vditor-tools': path.resolve(__dirname, '../../packages/vditor-tools/src/index.ts'),
      '@prettier/plugin-xml': path.resolve(
        __dirname,
        '../../packages/monaco-tools/node_modules/@prettier/plugin-xml',
      ),
      'sql-formatter': path.resolve(
        __dirname,
        '../../packages/monaco-tools/node_modules/sql-formatter',
      ),
    },
  },
  server: {
    // host: '0.0.0.0',
    // port: 8888,
    proxy: {
      // '/apis/ws/info': {
      //   target,
      //   ws: true,
      //   changeOrigin: true,
      //   rewrite: (requestPath) => requestPath.replace('/apis/ws/info', '/apis/ws'),
      // },
      // '/apis/ws': {
      //   target,
      //   ws: true,
      //   changeOrigin: true,
      // },
      '/apis': {
        target,
        rewrite: (path) => path.replace(/^\/apis/, '/api'),
        changeOrigin: true,
      },
    },
  },
}));
