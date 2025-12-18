import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
// import {createSvgIconsPlugin} from 'vite-plugin-svg-icons'

const projectRootDir = path.resolve(__dirname)

export default defineConfig({
  plugins: [
    react({
      jsxRuntime: 'automatic', // 自动引入 jsx，不需要手动 import React
    })
    // createSvgIconsPlugin ({
    //   iconDirs: [path.resolve(process.cwd(), 'public/svg')],
    //   symbolId: '[dir]/[name]',
    // }),
  ],
  base: process.env.NODE_ENV === 'production' ? '/locode' : '',
  resolve: {
    alias: {
      '@': path.resolve(projectRootDir, 'src'),
    },
  },
  server: {
    // https: true,
    host: '0.0.0.0',
    port: 8080,
    proxy: {
      '/apis': {
        // target: 'https://cloud.centit.com',
        target: 'http://192.168.134.250:31175',
        // target: 'http://192.168.133.15:8080', // 杨
        changeOrigin: true,
      },
    },
  },
})
