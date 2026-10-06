import { defineConfig } from 'vitepress';
import { createDocumentsTheme } from './theme-config';
import { documentsResource as documentsText } from '../../src/locale-resources';
import { documentsAccessibilityPlugin } from './theme-accessibility-plugin.mjs';

export default defineConfig({
  title: 'Locode IDE',
  description: documentsText('locodeIdeUserGuide', 'zh-CN'),
  base: process.env.VITEPRESS_BASE ?? '/documents/',
  lang: 'zh-CN',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: createDocumentsTheme('zh-CN'),
  vite: { plugins: [documentsAccessibilityPlugin()], ssr: { noExternal: ['@shenbi/i18n'] } },
});
