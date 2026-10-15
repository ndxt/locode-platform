import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const mobileShellResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('mobileShell', mobileShellResources);

export type ShellTextKey = keyof typeof zhCN;

export function shellText(key: ShellTextKey, values: Record<string, unknown> = {}): string {
  return String(i18n.t(key, { ns: 'mobileShell', ...values }));
}

export interface ShellMessage {
  key: ShellTextKey;
  values?: Record<string, unknown>;
}

export class ShellUiError extends Error {
  readonly display: ShellMessage;
  readonly authRequired: boolean;

  constructor(display: ShellMessage, authRequired = false) {
    super(shellText(display.key, display.values ?? {}));
    this.name = 'ShellUiError';
    this.display = display;
    this.authRequired = authRequired;
  }
}

export function shellMessage(
  key: ShellTextKey,
  values?: Record<string, unknown>,
  authRequired = false,
): ShellUiError {
  return new ShellUiError({ key, ...(values ? { values } : {}) }, authRequired);
}

export function shellError(error: unknown, fallback: ShellTextKey): string | ShellMessage {
  if (error instanceof ShellUiError) return error.display;
  return error instanceof Error && error.message ? error.message : { key: fallback };
}

export function displayShellMessage(message: string | ShellMessage): string {
  return typeof message === 'string' ? message : shellText(message.key, message.values ?? {});
}
