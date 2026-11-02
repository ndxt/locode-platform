import {
  getContractPropEntries,
  type ContractPropsInput,
  type ContractPropDependsOn,
} from '../types/contract';
import { isContractPropVisible } from '../types/contract-visibility';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function pointer(path: string, key: string | number): string {
  return `${path}/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;
}

export function pointerSegments(path: string): string[] {
  return path === ''
    ? []
    : path
        .slice(1)
        .split('/')
        .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
}

export function valueAtPointer(content: unknown, path: string): unknown {
  let value = content;
  for (const key of pointerSegments(path)) {
    if (!value || typeof value !== 'object') return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

export function isMissingValue(value: unknown): boolean {
  if (isRecord(value) && '__type__' in value && 'value' in value)
    return isMissingValue(value.value);
  return (
    value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
  );
}

function hasDynamicDependency(
  condition: ContractPropDependsOn,
  values: Record<string, unknown>,
): boolean {
  if (typeof condition === 'object') {
    if ('all' in condition) return condition.all.some((item) => hasDynamicDependency(item, values));
    if ('any' in condition) return condition.any.some((item) => hasDynamicDependency(item, values));
    if ('not' in condition) return hasDynamicDependency(condition.not, values);
  }
  const field = typeof condition === 'string' ? condition : condition.field;
  let value: unknown = values;
  for (const part of field.split('.')) value = isRecord(value) ? value[part] : undefined;
  if (isRecord(value) && value.__type__ === 'expression') return true;
  return typeof value === 'string' && /^(?:\{\{|=)/.test(value.trim());
}

export function missingContractProps(
  contract: { props?: ContractPropsInput } | undefined,
  values: Record<string, unknown>,
): string[] {
  const entries = getContractPropEntries(contract);
  const propsMeta = Object.fromEntries(entries.map(({ key, prop }) => [key, prop]));
  return entries
    .filter(
      ({ key, prop }) =>
        prop.required === true &&
        !(prop.dependsOn && hasDynamicDependency(prop.dependsOn, values)) &&
        isContractPropVisible(prop, { props: values, propsMeta }) &&
        isMissingValue(values[key]) &&
        isMissingValue(prop.default),
    )
    .map(({ key }) => key);
}
