import { defineConfig } from 'vitepress';
import { fileURLToPath } from 'node:url';
import { createDocumentsTheme } from './theme-config';
import { documentsResource as documentsText } from '../../src/locale-resources';
import { documentsAccessibilityPlugin } from './theme-accessibility-plugin.mjs';
import { readLocodeDevEnv } from '../../../../scripts/locode-dev-config.mjs';

const devEnv = readLocodeDevEnv();
const viteConfig = {
  // VitePress bundles Vite 5, whose envDir accepts a directory rather than false.
  // Keep documentation builds isolated from application/private .env files.
  envDir: fileURLToPath(new URL('./.no-env/', import.meta.url)),
  envPrefix: [],
  plugins: [documentsAccessibilityPlugin()],
  ssr: { noExternal: ['@shenbi/i18n'] },
};

export default defineConfig({
  title: 'Locode IDE',
  description: documentsText('locodeIdeUserGuide', 'zh-CN'),
  base: devEnv.VITEPRESS_BASE ?? '/documents/',
  lang: 'zh-CN',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: createDocumentsTheme('zh-CN'),
  vite: viteConfig,
});
