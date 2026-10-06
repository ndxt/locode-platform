import { defineConfig } from 'vite';
import { monacoLocalePlugin } from '../vite-locale-plugin.mjs';

export default defineConfig({
  plugins: [monacoLocalePlugin()],
  worker: { format: 'es', plugins: () => [monacoLocalePlugin()] },
  server: { host: '127.0.0.1', port: 5191, strictPort: true },
});
