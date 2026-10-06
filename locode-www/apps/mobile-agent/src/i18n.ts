import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const mobileAgentResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('mobileAgent', mobileAgentResources);

export type MobileTextKey = keyof typeof zhCN;

export function mobileText(key: MobileTextKey, values: Record<string, unknown> = {}): string {
  return String(i18n.t(key, { ns: 'mobileAgent', ...values }));
}

export interface MobileMessage {
  key: MobileTextKey;
  values?: Record<string, unknown>;
}

export class MobileUiError extends Error {
  readonly display: MobileMessage;

  constructor(key: MobileTextKey, values?: Record<string, unknown>) {
    super(mobileText(key, values));
    this.display = { key, values };
  }
}

export function mobileError(error: unknown, fallback: MobileTextKey): string | MobileMessage {
  if (error instanceof MobileUiError) return error.display;
  return error instanceof Error ? error.message : { key: fallback };
}

export function displayMobileMessage(message: string | MobileMessage): string {
  return typeof message === 'string' ? message : mobileText(message.key, message.values);
}
