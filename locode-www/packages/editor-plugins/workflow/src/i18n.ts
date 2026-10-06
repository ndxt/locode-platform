import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';
export const workflowResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('workflow', workflowResources);
const commonKeys = {
  cancel: 'cancel',
  close: 'close',
  delete: 'delete',
  refresh: 'refresh',
  confirm: 'confirm',
  search: 'search',
} as const;
export type WorkflowTextKey = keyof typeof zhCN | keyof typeof commonKeys;
export function workflowText(key: WorkflowTextKey, values: Record<string, unknown> = {}): string {
  const common = Object.hasOwn(commonKeys, key);
  return String(
    i18n.t(common ? commonKeys[key as keyof typeof commonKeys] : key, {
      ns: common ? 'common' : 'workflow',
      ...values,
    }),
  );
}

export class WorkflowUiError extends Error {
  constructor(
    readonly key: WorkflowTextKey,
    readonly values: Record<string, unknown> = {},
  ) {
    super(key);
    this.name = 'WorkflowUiError';
  }
}

export function workflowErrorText(error: unknown, fallback: WorkflowTextKey): string {
  if (error instanceof WorkflowUiError) return workflowText(error.key, error.values);
  if (error instanceof Error) return error.message;
  if (typeof error === 'string' && error) return error;
  return workflowText(fallback);
}
