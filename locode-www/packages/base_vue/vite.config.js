import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path'
// import {createSvgIconsPlugin} from 'vite-plugin-svg-icons'

const projectRootDir = path.resolve(__dirname)

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  define: {
    global: 'globalThis',
  },
  optimizeDeps: {
    include: ['sockjs-client', '@stomp/stompjs'],
  },
  base: mode === 'cloud' ? '/locode/v2' : process.env.NODE_ENV === 'production' ? '/' : '',
  resolve: {
    alias: {
      '@': path.resolve(projectRootDir, 'src'),
    },
  },
  server: {
    // https: true,
    host: 'localhost',
    port: 8888,
    strictPort: false,
    proxy: {
      // '/apis/ws/info': {
      //   target: 'http://192.168.133.23:8080', // 杨
      //   ws: true,
      //   changeOrigin: true,
      //   rewrite: (path) => path.replace('/apis/ws/info', '/apis/ws'),
      // },
      // '/apis/ws': {
      //   target: 'http://192.168.133.23:8080', // 杨
      //   ws: true,
      //   changeOrigin: true,
      // },
      '/apis': {
        target: 'http://192.168.134.250:30659',
        // target: 'http://192.168.133.23:8080', // 杨
        changeOrigin: true,
      },
      '/locode/api': {
        target: 'https://cloud.centit.com',
        changeOrigin: true,
      },
    },
  },
}))
