import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/locode/v2/applications/' : '/',
  define: {
    'import.meta.env.VITE_LOCODE_API_PREFIX': JSON.stringify(
      command === 'build' ? '/locode/v2/api' : '',
    ),
  },
  plugins: [react()],
  build: {
    rollupOptions: {
      plugins: [
        command === 'build'
          ? (visualizer({
              filename: 'dist/stats.html',
              template: 'treemap',
              gzipSize: true,
              brotliSize: true,
              open: false,
            }) as any)
          : null,
      ],
    },
  },
  server: {
    proxy: {
      // '/apis/locode': {
      //   target: 'http://192.168.133.23:8080',
      //   changeOrigin: true,
      //   rewrite: (proxyPath) => proxyPath.replace(/^\/apis\/locode/, '/apis'),
      // },
      '/apis/locode': {
        target: 'https://cloud.centit.com/locode/v2',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/apis\/locode/, '/api'),
      },
    },
  },
  appType: 'spa',
  resolve: {
    alias: [
      {
        find: '@shenbi/engine',
        replacement: path.resolve(__dirname, '../../packages/engine/src/index.ts'),
      },
      {
        find: '@shenbi/schema',
        replacement: path.resolve(__dirname, '../../packages/schema/types/index.ts'),
      },
    ],
  },
}));
