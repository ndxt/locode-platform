import { registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const expressionInputLocaleResources = { 'zh-CN': zhCN, 'en-US': enUS } as const;
registerTranslationNamespace('expressionInput', expressionInputLocaleResources);
