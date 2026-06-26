import type {
  ContractEnumOption,
  ContractProp,
  ContractPropCondition,
  ContractPropDependencyScope,
  ContractPropDependsOn,
  ContractPropSetterConfig,
} from './contract';

export interface ContractPropVisibilityContext {
  props?: Record<string, unknown>;
  propsMeta?: Record<string, ContractProp>;
  row?: Record<string, unknown>;
  rowMeta?: Record<string, ContractProp>;
  document?: Record<string, unknown>;
  documentMeta?: Record<string, ContractProp>;
  defaultScope?: ContractPropDependencyScope;
}

interface ResolvedContractValue {
  exists: boolean;
  value: unknown;
}

function normalizeSetterConfig(prop: ContractProp): ContractPropSetterConfig | undefined {
  if (!prop.setter) {
    return undefined;
  }
  if (typeof prop.setter === 'string') {
    return { type: prop.setter };
  }
  return prop.setter;
}

function getPropDependsOn(prop: ContractProp): ContractPropDependsOn | undefined {
  return prop.dependsOn ?? normalizeSetterConfig(prop)?.dependsOn;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readPath(
  source: Record<string, unknown> | undefined,
  path: string,
): ResolvedContractValue {
  if (!source) {
    return { exists: false, value: undefined };
  }
  const segments = path.split('.').filter(Boolean);
  if (segments.length === 0) {
    return { exists: false, value: undefined };
  }

  let current: unknown = source;
  for (const segment of segments) {
    if (!isRecord(current) || !Object.prototype.hasOwnProperty.call(current, segment)) {
      return { exists: false, value: undefined };
    }
    current = current[segment];
  }
  return { exists: true, value: current };
}

function readMetaDefault(
  meta: Record<string, ContractProp> | undefined,
  path: string,
): ResolvedContractValue {
  if (!meta) {
    return { exists: false, value: undefined };
  }

  if (Object.prototype.hasOwnProperty.call(meta, path)) {
    const prop = meta[path];
    if (prop && Object.prototype.hasOwnProperty.call(prop, 'default')) {
      return { exists: true, value: prop.default };
    }
    return { exists: false, value: undefined };
  }

  const [firstSegment, ...restSegments] = path.split('.').filter(Boolean);
  if (!firstSegment || restSegments.length === 0) {
    return { exists: false, value: undefined };
  }
  let currentProp: ContractProp | undefined = meta[firstSegment];
  if (currentProp === undefined) {
    return { exists: false, value: undefined };
  }
  for (const segment of restSegments) {
    const currentShape: Record<string, ContractProp> | undefined = currentProp.shape;
    const nextProp: ContractProp | undefined = currentShape?.[segment];
    if (nextProp === undefined) {
      return { exists: false, value: undefined };
    }
    currentProp = nextProp;
  }
  const resolvedProp = currentProp;
  if (resolvedProp && Object.prototype.hasOwnProperty.call(resolvedProp, 'default')) {
    return { exists: true, value: resolvedProp.default };
  }
  return { exists: false, value: undefined };
}

function resolveScope(
  context: ContractPropVisibilityContext,
  scope: ContractPropDependencyScope,
): {
  values: Record<string, unknown> | undefined;
  meta: Record<string, ContractProp> | undefined;
} {
  if (scope === 'row') {
    return { values: context.row, meta: context.rowMeta };
  }
  if (scope === 'document') {
    return { values: context.document, meta: context.documentMeta };
  }
  return { values: context.props, meta: context.propsMeta };
}

function resolveConditionValue(
  condition: ContractPropCondition,
  context: ContractPropVisibilityContext,
): ResolvedContractValue {
  const scope = condition.scope ?? context.defaultScope ?? 'props';
  const source = resolveScope(context, scope);
  const explicit = readPath(source.values, condition.field);
  if (explicit.exists) {
    return explicit;
  }
  return readMetaDefault(source.meta, condition.field);
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) {
    return true;
  }
  if (typeof value === 'string') {
    return value.length === 0;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (isRecord(value)) {
    return Object.keys(value).length === 0;
  }
  return false;
}

function isSameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function inferOperator(condition: ContractPropCondition): NonNullable<ContractPropCondition['op']> {
  if (condition.op) {
    return condition.op;
  }
  if (Object.prototype.hasOwnProperty.call(condition, 'value')) {
    return 'eq';
  }
  if (Object.prototype.hasOwnProperty.call(condition, 'values')) {
    return 'in';
  }
  return 'truthy';
}

function evaluateCondition(
  condition: ContractPropCondition,
  context: ContractPropVisibilityContext,
): boolean {
  const resolved = resolveConditionValue(condition, context);
  const operator = inferOperator(condition);

  if (operator === 'exists') {
    return resolved.exists;
  }
  if (operator === 'empty') {
    return isEmptyValue(resolved.value);
  }
  if (operator === 'notEmpty') {
    return !isEmptyValue(resolved.value);
  }
  if (operator === 'truthy') {
    return Boolean(resolved.value);
  }
  if (operator === 'falsy') {
    return !resolved.value;
  }
  if (operator === 'eq') {
    return isSameValue(resolved.value, condition.value);
  }
  if (operator === 'ne') {
    return !isSameValue(resolved.value, condition.value);
  }
  if (operator === 'in') {
    return (condition.values ?? []).some((value) => isSameValue(resolved.value, value));
  }
  if (operator === 'notIn') {
    return !(condition.values ?? []).some((value) => isSameValue(resolved.value, value));
  }
  return true;
}

function isCondition(value: ContractPropDependsOn): value is ContractPropCondition {
  return typeof value === 'object' && value !== null && 'field' in value;
}

export function evaluateContractPropDependsOn(
  dependsOn: ContractPropDependsOn,
  context: ContractPropVisibilityContext = {},
): boolean {
  if (typeof dependsOn === 'string') {
    return evaluateCondition({ field: dependsOn }, context);
  }
  if (isCondition(dependsOn)) {
    return evaluateCondition(dependsOn, context);
  }
  if ('all' in dependsOn) {
    return dependsOn.all.every((item) => evaluateContractPropDependsOn(item, context));
  }
  if ('any' in dependsOn) {
    return dependsOn.any.some((item) => evaluateContractPropDependsOn(item, context));
  }
  if ('not' in dependsOn) {
    return !evaluateContractPropDependsOn(dependsOn.not, context);
  }
  return true;
}

export function isContractPropVisible(
  prop: ContractProp,
  context: ContractPropVisibilityContext = {},
): boolean {
  const dependsOn = getPropDependsOn(prop);
  if (!dependsOn) {
    return true;
  }
  return evaluateContractPropDependsOn(dependsOn, context);
}

export function isContractEnumOptionVisible(
  option: ContractEnumOption,
  context: ContractPropVisibilityContext = {},
): boolean {
  if (!option.dependsOn) {
    return true;
  }
  return evaluateContractPropDependsOn(option.dependsOn, context);
}
