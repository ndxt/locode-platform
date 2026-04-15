import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    global: 'globalThis',
  },
  server: {
    port: 5180,
    strictPort: false,
    proxy: {
      '/apis': {
        target: 'http://192.168.133.23:8080',
        changeOrigin: true,
      },
    },
  },
  appType: 'spa',
});
