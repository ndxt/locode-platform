import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zh from './locales/zh-CN.json';
import en from './locales/en-US.json';

registerTranslationNamespace('pluginProjectStats', { 'zh-CN': zh, 'en-US': en });

export { i18n };
