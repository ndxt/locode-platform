import { i18n } from '@shenbi/i18n/core';
import './i18n';

/** Monaco's official scoped NLS keys are supplied by the build transform. */
export function localize(key: string, message: string, ...args: unknown[]): string {
  const translated = String(i18n.t(key, {
    ns: 'monacoTools', keySeparator: false, nsSeparator: false, defaultValue: message,
  }));
  return translated.replace(/\{(\d+)\}/g, (match, index: string) =>
    Number(index) < args.length ? String(args[Number(index)]) : match,
  );
}

export function getConfiguredDefaultLocale(): string {
  return i18n.language;
}

const LOCALIZED_VALUE = Symbol('Monaco localized property');

export function monacoLocalizedValue(value: () => unknown) {
  return { [LOCALIZED_VALUE]: value };
}

export function monacoLocalizedObject<T extends object>(object: T): T {
  for (const name of Object.keys(object)) {
    const value = (object as Record<string, unknown>)[name];
    if (!value || typeof value !== 'object' || !(LOCALIZED_VALUE in value)) continue;
    let resolve = value[LOCALIZED_VALUE] as () => unknown;
    Object.defineProperty(object, name, {
      configurable: true, enumerable: true,
      get: () => resolve(),
      set: (next) => { resolve = () => next; },
    });
  }
  return object;
}

type Binding = { kind: 'attribute' | 'property'; value: () => unknown };
const targets = new Set<WeakRef<object>>();
const bindings = new WeakMap<object, Map<string, Binding>>();
const refreshers = new Set<WeakRef<object>>();
const refreshCallbacks = new WeakMap<object, (target: object) => void>();

function bind(target: object, name: string, binding: Binding): void {
  let current = bindings.get(target);
  if (!current) {
    current = new Map();
    bindings.set(target, current);
    targets.add(new WeakRef(target));
  }
  current.set(`${binding.kind}:${name}`, binding);
}

export function bindMonacoProperty(target: object, name: string, value: () => unknown): unknown {
  const result = value();
  (target as Record<string, unknown>)[name] = result;
  bind(target, name, { kind: 'property', value });
  return result;
}

export function bindMonacoAttribute(target: Element, name: string, value: () => unknown): void {
  target.setAttribute(name, String(value()));
  bind(target, name, { kind: 'attribute', value });
}

export function bindMonacoRefresh<T extends object>(target: T, refresh: (target: T) => void): void {
  refreshers.add(new WeakRef(target));
  refreshCallbacks.set(target, (current) => refresh(current as T));
}

export function refreshMonacoLocale(): void {
  for (const reference of targets) {
    const target = reference.deref();
    if (!target) { targets.delete(reference); continue; }
    for (const [name, binding] of bindings.get(target) ?? []) {
      const property = name.slice(name.indexOf(':') + 1);
      if (binding.kind === 'attribute') (target as Element).setAttribute(property, String(binding.value()));
      else (target as Record<string, unknown>)[property] = binding.value();
    }
  }
  for (const reference of refreshers) {
    const target = reference.deref();
    if (!target) { refreshers.delete(reference); continue; }
    refreshCallbacks.get(target)?.(target);
  }
}

i18n.on('languageChanged', refreshMonacoLocale);
