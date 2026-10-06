import { i18n, registerTranslationNamespace } from '@shenbi/i18n';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const logicFlowResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('logicFlow', logicFlowResources);
const commonKeys = { close: 'close', delete: 'delete' } as const;
export type LogicFlowTextKey = keyof typeof zhCN | keyof typeof commonKeys;
export function logicFlowText(key: LogicFlowTextKey, values: Record<string, unknown> = {}): string {
  const common = Object.hasOwn(commonKeys, key);
  return String(
    i18n.t(common ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: common ? 'common' : 'logicFlow',
      ...values,
    }),
  );
}
