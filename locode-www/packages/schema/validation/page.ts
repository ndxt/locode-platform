import { compileAssistantPageActions } from '../types/assistant-page';
import type { PageSchema } from '../types/page';
import { getBuiltinContractForSurface } from '../contracts';
import { getActionContract } from '../contracts/action-contracts';
import { getContractProp } from '../types/contract';
import { getExpressionSource, isExpressionString } from '../types/expression';
import { isMissingValue, isRecord, missingContractProps, pointer } from './shared';
import type { ValidationIssue } from './types';

type RecordValue = Record<string, unknown>;
type PageSurface = 'page' | 'mobile';

interface PageNode {
  value: RecordValue;
  path: string;
  dialog: boolean;
}

/** Only definite local configuration errors; no expression evaluation or resource reads. */
export function validatePage(content: unknown, surface: PageSurface): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (
    code: string,
    path: string,
    params?: ValidationIssue['params'],
    nodeId?: string,
    level: ValidationIssue['level'] = 'error',
  ) => {
    issues.push({
      code: `page.${code}`,
      level,
      messageKey: `validation.page.${code}`,
      ...(params ? { params } : {}),
      target: { path, ...(nodeId ? { nodeId } : {}) },
    });
  };

  if (!isRecord(content)) {
    add('documentInvalid', '');
    return issues;
  }
  if (content.assistantActions !== undefined) {
    try {
      compileAssistantPageActions({
        ...(content as unknown as PageSchema),
        ...(surface === 'mobile' ? { surface } : {}),
      });
    } catch (error) {
      const path =
        error instanceof Error && error.message.startsWith('/assistantActions')
          ? error.message
          : '/assistantActions';
      add('assistantActionInvalid', path);
    }
  }
  const nodes: PageNode[] = [];
  const ids = new Set<string>();
  const walkNodes = (
    value: unknown,
    path: string,
    hidden = false,
    dialog = false,
    required = false,
  ) => {
    if (Array.isArray(value)) {
      value.forEach((child, index) =>
        walkNodes(child, pointer(path, index), hidden, dialog, required),
      );
      return;
    }
    if (!isRecord(value) || typeof value.component !== 'string' || !value.component.trim()) {
      if (required) add('nodeInvalid', path);
      return;
    }
    const nodeId = typeof value.id === 'string' && value.id.trim() ? value.id : undefined;
    if (nodeId) {
      if (ids.has(nodeId)) add('nodeIdDuplicate', pointer(path, 'id'), { id: nodeId }, nodeId);
      ids.add(nodeId);
    }
    const hiddenField = isConstantFalse(value.if)
      ? 'if'
      : isConstantFalse(value.show)
        ? 'show'
        : '';
    if (hiddenField && !hidden) {
      add(
        'nodeAlwaysHidden',
        pointer(path, hiddenField),
        { field: hiddenField },
        nodeId,
        'warning',
      );
    }
    const nextHidden = hidden || Boolean(hiddenField);
    nodes.push({ value, path, dialog });
    walkNodes(value.children, pointer(path, 'children'), nextHidden);
    if (isRecord(value.slots)) {
      for (const [key, slot] of Object.entries(value.slots)) {
        walkNodes(slot, pointer(pointer(path, 'slots'), key), nextHidden, false, true);
      }
    }
    const props = isRecord(value.props) ? value.props : {};
    const columns = value.columns ?? props.columns;
    const columnsPath =
      value.columns !== undefined
        ? pointer(path, 'columns')
        : pointer(pointer(path, 'props'), 'columns');
    if (Array.isArray(columns)) {
      columns.forEach((column, index) => {
        if (!isRecord(column)) return;
        for (const key of ['render', 'editRender']) {
          if (column[key] !== undefined) {
            walkNodes(
              column[key],
              pointer(pointer(columnsPath, index), key),
              nextHidden,
              false,
              true,
            );
          }
        }
      });
    }
    if (isRecord(value.errorBoundary) && value.errorBoundary.fallback !== undefined) {
      walkNodes(
        value.errorBoundary.fallback,
        pointer(pointer(path, 'errorBoundary'), 'fallback'),
        nextHidden,
        false,
        true,
      );
    }
  };

  if (content.body === undefined || (Array.isArray(content.body) && content.body.length === 0)) {
    add('bodyRequired', '/body');
  } else {
    walkNodes(content.body, '/body', false, false, true);
  }
  if (content.dialogs !== undefined) {
    if (Array.isArray(content.dialogs)) walkNodes(content.dialogs, '/dialogs', false, true);
    else add('dialogsInvalid', '/dialogs');
  }
  if (content.templates !== undefined) {
    if (isRecord(content.templates)) {
      for (const [key, template] of Object.entries(content.templates)) {
        walkNodes(template, pointer('/templates', key), false, false, true);
      }
    } else add('templatesInvalid', '/templates');
  }

  const chains: Array<{ value: unknown; path: string; nodeId?: string }> = [];
  const methods = isRecord(content.methods) ? content.methods : {};
  if (content.methods !== undefined && !isRecord(content.methods))
    add('methodsInvalid', '/methods');
  for (const [name, method] of Object.entries(methods)) {
    const path = pointer('/methods', name);
    if (!isRecord(method) || !Array.isArray(method.body))
      add('methodBodyInvalid', pointer(path, 'body'));
    else chains.push({ value: method.body, path: pointer(path, 'body') });
  }
  if (isRecord(content.lifecycle)) {
    for (const [key, chain] of Object.entries(content.lifecycle)) {
      const meta = isRecord(content.lifecycleMeta) ? content.lifecycleMeta[key] : undefined;
      if (!isRecord(meta) || meta.enabled !== false)
        chains.push({ value: chain, path: pointer('/lifecycle', key) });
    }
  }
  if (Array.isArray(content.watchers)) {
    content.watchers.forEach((watcher, index) => {
      if (!isRecord(watcher) || watcher.enabled === false) return;
      const watcherPath = pointer('/watchers', index);
      if (
        typeof watcher.methodName === 'string' &&
        watcher.methodName.trim() &&
        !isExpressionString(watcher.methodName) &&
        !Object.hasOwn(methods, watcher.methodName)
      ) {
        add('methodNotFound', pointer(watcherPath, 'methodName'), { name: watcher.methodName });
      }
      if (watcher.handler !== undefined)
        chains.push({ value: watcher.handler, path: pointer(watcherPath, 'handler') });
    });
  }
  if (isRecord(content.dataSources)) {
    for (const [key, source] of Object.entries(content.dataSources)) {
      if (!isRecord(source)) continue;
      for (const callback of ['onSuccess', 'onError', 'onFinally']) {
        if (source[callback] !== undefined) {
          chains.push({
            value: source[callback],
            path: pointer(pointer('/dataSources', key), callback),
          });
        }
      }
    }
  }

  for (const { value: node, path, dialog } of nodes) {
    const component = node.component as string;
    const nodeId = typeof node.id === 'string' ? node.id : undefined;
    const props = isRecord(node.props) ? node.props : {};
    const contract = getBuiltinContractForSurface(surface, component);
    const effectiveProps =
      dialog && (component === 'Modal' || component === 'Drawer')
        ? { ...props, open: false }
        : props;
    for (const field of missingContractProps(contract, effectiveProps)) {
      const fieldPath = pointer(pointer(path, 'props'), field);
      add('componentPropRequired', fieldPath, { component, field }, nodeId);
      issues[issues.length - 1]!.target.fieldKey = field;
    }
    for (const field of ['visible', 'text', 'actionChain']) {
      if (Object.hasOwn(node, field))
        add('nodeFieldUnsupported', pointer(path, field), { field }, nodeId);
    }
    for (const key of Object.keys(props)) {
      if (contract && /^on[A-Z]/.test(key) && getContractProp(contract, key)?.type !== 'function')
        add('eventInProps', pointer(pointer(path, 'props'), key), { event: key }, nodeId);
    }
    if (isRecord(node.events)) {
      for (const [key, chain] of Object.entries(node.events)) {
        const meta = isRecord(node.eventMeta) ? node.eventMeta[key] : undefined;
        if (!isRecord(meta) || meta.enabled !== false) {
          chains.push({
            value: chain,
            path: pointer(pointer(path, 'events'), key),
            ...(nodeId ? { nodeId } : {}),
          });
        }
      }
    }
  }

  const walkActions = (value: unknown, path: string, nodeId?: string) => {
    if (!Array.isArray(value)) {
      add('actionChainInvalid', path, undefined, nodeId);
      return;
    }
    value.forEach((action, index) => {
      const actionPath = pointer(path, index);
      if (!isRecord(action) || typeof action.type !== 'string' || !action.type.trim()) {
        add('actionInvalid', actionPath, undefined, nodeId);
        return;
      }
      const contract = getActionContract(action.type);
      if (!contract) {
        add('actionUnknown', pointer(actionPath, 'type'), { type: action.type }, nodeId);
        return;
      }
      for (const param of Object.values(contract.params)) {
        const missing =
          action[param.name] === undefined ||
          (param.type === 'string' && isMissingValue(action[param.name]));
        if (param.required && missing && param.default === undefined) {
          add(
            'actionParamRequired',
            pointer(actionPath, param.name),
            { type: action.type, field: param.name },
            nodeId,
          );
        }
      }
      if (
        action.type === 'callMethod' &&
        typeof action.name === 'string' &&
        action.name.trim() &&
        !isExpressionString(action.name) &&
        !Object.hasOwn(methods, action.name)
      ) {
        add('methodNotFound', pointer(actionPath, 'name'), { name: action.name }, nodeId);
      }
      if (
        action.type === 'fetch' &&
        typeof action.datasource === 'string' &&
        action.datasource.trim() &&
        !isExpressionString(action.datasource) &&
        (!isRecord(content.dataSources) || !Object.hasOwn(content.dataSources, action.datasource))
      ) {
        add(
          'datasourceNotFound',
          pointer(actionPath, 'datasource'),
          { name: action.datasource },
          nodeId,
        );
      }
      if (action.type === 'callMethod' && Object.hasOwn(action, 'args')) {
        add('actionFieldUnsupported', pointer(actionPath, 'args'), { field: 'args' }, nodeId);
      }
      for (const child of contract.subChains ?? []) {
        if (action[child.name] !== undefined)
          walkActions(action[child.name], pointer(actionPath, child.name), nodeId);
      }
    });
  };
  for (const chain of chains) walkActions(chain.value, chain.path, chain.nodeId);
  return issues;
}

function isConstantFalse(value: unknown): boolean {
  return value === false || (isExpressionString(value) && getExpressionSource(value) === 'false');
}
