import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

registerTranslationNamespace('pluginAppSettings', { 'zh-CN': zhCN, 'en-US': enUS });

export { i18n };
