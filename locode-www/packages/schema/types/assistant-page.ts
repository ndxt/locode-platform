import type { PageSchema } from './page';
import type { SchemaNode } from './node';

export interface PageAssistantAction {
  label: string;
  effect: 'query';
  inputs: string[];
  formRef: string;
  method: string;
  result?: { apiId: string; path: string[]; label: string; unit: string };
}

export interface AssistantPageGateway {
  gatewayFileId: string;
  /** Formal gateway query name -> declared page input. */
  bindings: Record<string, string>;
  assignments: Array<{ key: string; path: string[] }>;
}

export interface CompiledAssistantPageAction {
  declaration: PageAssistantAction;
  gateways: AssistantPageGateway[];
  dateFormats: Record<string, string>;
}

const id = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[A-Za-z_$][a-zA-Z_$0-9]{0,63}$/.test(s) &&
  !['__proto__', 'constructor', 'prototype'].includes(s);
const resourceId = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[a-zA-Z0-9_-]{1,64}$/.test(s) &&
  !['__proto__', 'constructor', 'prototype'].includes(s);
const label = (s: unknown): s is string =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= 160 && !s.includes('{{');
const record = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const keys = (x: Record<string, unknown>, allowed: string[]) =>
  Object.keys(x).every((k) => allowed.includes(k));

function invalid(path: string): never {
  throw new Error(path);
}

function nodes(value: unknown, visit: (node: SchemaNode) => void) {
  if (Array.isArray(value)) {
    for (const child of value) nodes(child, visit);
  } else if (record(value) && typeof value.component === 'string') {
    visit(value as SchemaNode);
    nodes(value.children, visit);
  }
}

export function isAssistantPageManualEvent(component: string, key: string): boolean {
  return (
    (component === 'Button' && key === 'onClick') || (component === 'Form' && key === 'onFinish')
  );
}

export function isAssistantPageCallbackProp(key: string): boolean {
  return /^(?:on|before|after)[A-Z]/.test(key) || key === 'loadMore' || key === 'ref';
}

function manualHandler(component: string | undefined, key: string, chain: unknown): boolean {
  return (
    component !== undefined &&
    isAssistantPageManualEvent(component, key) &&
    Array.isArray(chain) &&
    chain.every((step) => record(step) && id(step.type))
  );
}

// Walk every renderable position, including columns, slots, templates and schema-like props.
// Manual action chains keep their own callbacks; they are entered only by their declared event.
function validRenderTree(value: unknown, propsOf?: string): boolean {
  if (Array.isArray(value)) return value.every((child) => validRenderTree(child));
  if (!record(value)) return true;
  const component =
    propsOf === undefined && typeof value.component === 'string' ? value.component : undefined;
  if (propsOf !== undefined && (value.type === 'JSExpression' || value.__type === 'JSExpression'))
    return false;
  if (
    component === 'Model' ||
    component?.includes('{{') ||
    value.type === 'JSFunction' ||
    value.__type === 'JSFunction'
  )
    return false;
  return Object.entries(value).every(([key, child]) => {
    if (component !== undefined && key === 'eventMeta') return true;
    if (component !== undefined && key === 'events')
      return (
        record(child) &&
        Object.entries(child).every(([event, chain]) => manualHandler(component, event, chain))
      );
    if (component !== undefined && key === 'props')
      return record(child) && validRenderTree(child, component);
    if (isAssistantPageCallbackProp(key)) return manualHandler(propsOf, key, child);
    return validRenderTree(child);
  });
}

function compileGateway(
  value: unknown,
  inputs: string[],
  page: PageSchema,
  path: string,
): AssistantPageGateway {
  if (
    !record(value) ||
    !keys(value, ['type', 'gatewayFileId', 'method', 'params', 'onSuccess']) ||
    value.type !== 'callGateway' ||
    value.method !== 'GET' ||
    !resourceId(value.gatewayFileId)
  )
    invalid(path);
  const bindings: Record<string, string> = {};
  const params = value.params === undefined ? {} : value.params;
  if (!record(params) || Object.keys(params).length > 16) invalid(path);
  for (const [key, ref] of Object.entries(params)) {
    const input =
      typeof ref === 'string' && /^\{\{\s*params\.([A-Za-z_$][\w$]*)\s*\}\}$/.exec(ref)?.[1];
    if (!id(key) || !input || !inputs.includes(input)) invalid(path);
    bindings[key] = input;
  }
  const success = value.onSuccess === undefined ? [] : value.onSuccess;
  if (!Array.isArray(success) || success.length > 16) invalid(path);
  const assignments = success.map((set: unknown) => {
    if (
      !record(set) ||
      !keys(set, ['type', 'key', 'value']) ||
      set.type !== 'setState' ||
      !id(set.key) ||
      set.key.startsWith('__') ||
      !Object.hasOwn(page.state ?? {}, set.key) ||
      typeof set.value !== 'string'
    )
      invalid(path);
    const match = /^\{\{\s*response((?:\.[A-Za-z_$][\w$]*)*)\s*\}\}$/.exec(set.value);
    if (!match) invalid(path);
    const segments = match[1]!.split('.').slice(1);
    if (segments.length > 6 || !segments.every(id)) invalid(path);
    return { key: set.key, path: segments };
  });
  return { gatewayFileId: value.gatewayFileId, bindings, assignments };
}

/** Interpretable, closed subset of authored methods. No compiled JS or arbitrary ActionChain is dispatched. */
export function compileAssistantPageActions(
  page: PageSchema,
): Record<string, CompiledAssistantPageAction> {
  if (page.assistantActions === undefined) return {};
  if (
    !record(page.assistantActions) ||
    Object.keys(page.assistantActions).length > 16 ||
    Object.keys(page.assistantActions).length === 0 ||
    page.surface === 'mobile' ||
    ![page.body, page.dialogs, page.templates].every((root) => validRenderTree(root)) ||
    page.watchers?.some((watcher) => watcher.enabled !== false) ||
    page.syncToUrl?.length ||
    Object.values(page.dataSources ?? {}).some((ds) => ds.auto || ds.deps?.length)
  )
    invalid('/assistantActions');
  const compiled: Record<string, CompiledAssistantPageAction> = {};
  for (const [name, definition] of Object.entries(page.assistantActions)) {
    const path = '/assistantActions/' + name.replace(/~/g, '~0').replace(/\//g, '~1');
    if (
      !id(name) ||
      !record(definition) ||
      !keys(definition, ['label', 'effect', 'inputs', 'formRef', 'method', 'result']) ||
      !label(definition.label) ||
      definition.effect !== 'query' ||
      !id(definition.method) ||
      !resourceId(definition.formRef) ||
      !Array.isArray(definition.inputs) ||
      definition.inputs.length > 16 ||
      !definition.inputs.every(id) ||
      new Set(definition.inputs).size !== definition.inputs.length
    )
      invalid(path);
    const { inputs, method, formRef, result } = definition;
    const fields = page.paramsSchema ?? {};
    if (
      inputs.some(
        (key) =>
          !Object.hasOwn(fields, key) ||
          !['string', 'boolean', 'number'].includes(fields[key]!.kind) ||
          fields[key]!.typeRef ||
          fields[key]!.oneOf ||
          fields[key]!.customType,
      )
    )
      invalid(path + '/inputs');
    const target = Object.hasOwn(page.methods ?? {}, method) ? page.methods![method] : undefined;
    if (
      !target ||
      !Array.isArray(target.body) ||
      !target.body.length ||
      target.body.length > 16 ||
      JSON.stringify(target.params ?? []) !== JSON.stringify(inputs)
    )
      invalid(path + '/method');
    const forms: SchemaNode[] = [];
    nodes(page.body, (node) => {
      if (node.id === formRef && node.component === 'Form') forms.push(node);
    });
    if (forms.length !== 1) invalid(path + '/formRef');
    const dateFormats: Record<string, string> = {};
    nodes(forms[0]!.children, (item) => {
      if (
        item.component !== 'Form.Item' ||
        !id(item.props?.name) ||
        !inputs.includes(item.props.name)
      )
        return;
      const field = item.props.name;
      nodes(item.children, (control) => {
        if (control.component !== 'DatePicker') return;
        if (control.props?.format !== undefined && typeof control.props.format !== 'string')
          invalid(path + '/formRef');
        const format =
          control.props?.format ?? (control.props?.picker === 'year' ? 'YYYY' : undefined);
        if (typeof format === 'string' && format.length && !format.includes('{{'))
          dateFormats[field] = format;
      });
    });
    const gateways = target.body.map((step, index) =>
      compileGateway(step, inputs, page, path + '/method/' + index),
    );
    const apiIds = gateways.map((gateway) => gateway.gatewayFileId);
    if (new Set(apiIds).size !== gateways.length) invalid(path + '/method');
    if (
      result !== undefined &&
      (!record(result) ||
        !keys(result, ['apiId', 'path', 'label', 'unit']) ||
        !apiIds.includes(result.apiId) ||
        !Array.isArray(result.path) ||
        result.path.length > 6 ||
        !result.path.every(id) ||
        !label(result.label) ||
        !label(result.unit))
    )
      invalid(path + '/result');
    compiled[name] = { declaration: definition, gateways, dateFormats };
  }
  return compiled;
}
