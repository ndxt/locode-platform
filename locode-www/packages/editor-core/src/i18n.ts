import { i18n, registerTranslationNamespace } from '@shenbi/i18n/core';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const editorCoreResources = { 'zh-CN': zhCN, 'en-US': enUS };
registerTranslationNamespace('editorCore', editorCoreResources);

export type EditorCoreTextKey = keyof typeof zhCN;
const displayMarker = Symbol('editorCore.displayMessage');
type DisplayValue = { readonly displayMessage: string; readonly [displayMarker]: true };

function attachDisplayMessage<T extends object>(value: T, message: () => string): T & DisplayValue {
  Object.defineProperties(value, {
    displayMessage: { get: message },
    [displayMarker]: { value: true },
  });
  return value as T & DisplayValue;
}

/** Only the UI reads this projection; canonical messages stay in recovery, logs and protocols. */
export function getEditorCoreDisplayMessage(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !(displayMarker in value)) return undefined;
  return (value as DisplayValue).displayMessage;
}

export function withEditorCoreDisplayMessage<T extends object>(
  value: T,
  key: EditorCoreTextKey,
  values: Record<string, unknown> = {},
): T & DisplayValue {
  return attachDisplayMessage(value, () => String(i18n.t(key, { ns: 'editorCore', ...values })));
}

export function copyEditorCoreDisplayMessage<T extends object>(value: T, source: unknown): T {
  if (!source || typeof source !== 'object' || !(displayMarker in source)) return value;
  return attachDisplayMessage(value, () => (source as DisplayValue).displayMessage);
}

export function createEditorCoreDisplayError(
  canonicalMessage: string,
  key: EditorCoreTextKey,
  values: Record<string, unknown> = {},
  options?: ErrorOptions,
): Error & DisplayValue {
  return withEditorCoreDisplayMessage(new Error(canonicalMessage, options), key, values);
}
