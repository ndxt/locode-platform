import {
  getSchemaNodeByTreeId,
  getTreeIdBySchemaNodeId,
} from './schema-editor';
import type { PageSchema, SchemaNode } from '@shenbi/schema';

export interface SchemaTreeArrayPosition {
  targetParentTreeId?: string;
  index: number;
}

export interface SchemaNodeDropTarget {
  placement: 'before' | 'after' | 'inside' | 'root';
  targetNodeSchemaId?: string;
}

export interface SchemaComponentContractLike {
  children?: {
    type: string;
    default?: unknown;
  } | undefined;
}

export type SchemaComponentContractResolver = (
  componentType: string,
) => SchemaComponentContractLike | undefined;

const ROOT_LEVEL_PASSTHROUGH_COMPONENT_TYPES = new Set(['Space', 'Flex']);

export function cloneSchema(schema: PageSchema): PageSchema {
  if (typeof structuredClone === 'function') {
    return structuredClone(schema);
  }
  return JSON.parse(JSON.stringify(schema)) as PageSchema;
}

function isEmptyRootContainerNode(node: SchemaNode | undefined): boolean {
  return Boolean(
    node &&
      node.component === 'Container' &&
      (node.id === 'root-container' || node.id === undefined) &&
      (!Array.isArray(node.children) || node.children.length === 0),
  );
}

export function hasSchemaContent(schema: PageSchema): boolean {
  const bodyCount = Array.isArray(schema.body)
    ? schema.body.length === 1 && isEmptyRootContainerNode(schema.body[0])
      ? 0
      : schema.body.length
    : isEmptyRootContainerNode(schema.body)
      ? 0
      : (schema.body ? 1 : 0);
  const dialogCount = Array.isArray(schema.dialogs) ? schema.dialogs.length : (schema.dialogs ? 1 : 0);
  return bodyCount + dialogCount > 0;
}

export function getTreeArrayPosition(treeId: string | undefined): SchemaTreeArrayPosition | undefined {
  if (!treeId) {
    return undefined;
  }
  if (treeId === 'body') {
    return { index: 0 };
  }

  const tokens = treeId.split('.').filter(Boolean);
  const lastToken = tokens[tokens.length - 1];
  const index = Number(lastToken);
  if (!Number.isInteger(index)) {
    return undefined;
  }

  const parentTokens = tokens.slice(0, -1);
  if (parentTokens.length === 1 && parentTokens[0] === 'body') {
    return { index };
  }
  if (parentTokens.length === 1 && parentTokens[0] === 'dialogs') {
    return { targetParentTreeId: 'dialogs', index };
  }
  if (parentTokens[parentTokens.length - 1] === 'children') {
    const targetParentTreeId = parentTokens.slice(0, -1).join('.');
    return {
      ...(targetParentTreeId ? { targetParentTreeId } : {}),
      index,
    };
  }

  return undefined;
}

export function getInsertedNodeTreeId(position: {
  parentTreeId?: string | undefined;
  index: number;
}): string {
  if (!position.parentTreeId) {
    return `body.${position.index}`;
  }
  if (position.parentTreeId === 'dialogs') {
    return `dialogs.${position.index}`;
  }
  return `${position.parentTreeId}.children.${position.index}`;
}

export function isRootLevelTreeId(treeId: string | undefined): boolean {
  return Boolean(treeId && (treeId === 'body' || /^body\.\d+$/.test(treeId)));
}

export function canDropInsideComponent(
  componentType: string | undefined,
  resolveContract: SchemaComponentContractResolver,
): boolean {
  if (!componentType) {
    return false;
  }
  const contract = resolveContract(componentType);
  return Boolean(contract?.children && ['node', 'nodes', 'mixed'].includes(contract.children.type));
}

function canNodeAcceptChildren(
  node: SchemaNode,
  resolveContract: SchemaComponentContractResolver,
): boolean {
  const childrenContract = resolveContract(node.component)?.children;
  if (!childrenContract) {
    return false;
  }
  if (childrenContract.type === 'node' || childrenContract.type === 'nodes') {
    return true;
  }
  if (childrenContract.type !== 'mixed') {
    return false;
  }
  const hasTextDefault = Object.prototype.hasOwnProperty.call(childrenContract, 'default');
  if (Array.isArray(node.children)) {
    return hasTextDefault ? node.children.length > 0 : true;
  }
  return (
    node.children === undefined
    && !hasTextDefault
  );
}

export function canSchemaNodeAcceptCanvasChildren(
  schema: PageSchema,
  schemaNodeId: string | undefined,
  resolveContract: SchemaComponentContractResolver,
): boolean {
  if (!schemaNodeId) {
    return false;
  }
  const targetTreeId = getTreeIdBySchemaNodeId(schema, schemaNodeId);
  if (!targetTreeId) {
    return false;
  }
  const targetNode = getSchemaNodeByTreeId(schema, targetTreeId);
  if (!targetNode) {
    return false;
  }
  return canNodeAcceptChildren(targetNode, resolveContract);
}

export function createClonedNodeId(componentType: string): string {
  const normalized = componentType
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'node';
  const randomSuffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${normalized}-${randomSuffix}`;
}

export function cloneSchemaNodeWithFreshIds(node: SchemaNode): SchemaNode {
  const cloned = typeof structuredClone === 'function'
    ? structuredClone(node)
    : JSON.parse(JSON.stringify(node)) as SchemaNode;

  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map((item) => walk(item));
    }
    if (!value || typeof value !== 'object') {
      return value;
    }
    const record = value as Record<string, unknown>;
    const nextRecord = Object.fromEntries(
      Object.entries(record).map(([key, nested]) => [key, walk(nested)]),
    );
    if (typeof nextRecord.component === 'string') {
      nextRecord.id = createClonedNodeId(nextRecord.component);
    }
    return nextRecord;
  };

  return walk(cloned) as SchemaNode;
}

export function getContainerNodeCount(schema: PageSchema, parentTreeId?: string): number {
  if (!parentTreeId) {
    return Array.isArray(schema.body) ? schema.body.length : (schema.body ? 1 : 0);
  }
  if (parentTreeId === 'dialogs') {
    return Array.isArray(schema.dialogs) ? schema.dialogs.length : (schema.dialogs ? 1 : 0);
  }
  const parentNode = getSchemaNodeByTreeId(schema, parentTreeId);
  return Array.isArray(parentNode?.children) ? parentNode.children.length : 0;
}

export function getSingleBodyRootContainerTreeId(schema: PageSchema): string | undefined {
  if (Array.isArray(schema.body)) {
    if (schema.body.length !== 1) {
      return undefined;
    }
    const rootNode = schema.body[0];
    return rootNode?.component === 'Container' ? 'body.0' : undefined;
  }

  return schema.body.component === 'Container' ? 'body' : undefined;
}

export function isCanvasRootLevelTreeId(schema: PageSchema, treeId: string | undefined): boolean {
  if (isRootLevelTreeId(treeId)) {
    return true;
  }

  const rootContainerTreeId = getSingleBodyRootContainerTreeId(schema);
  if (!treeId || !rootContainerTreeId) {
    return false;
  }
  if (treeId === rootContainerTreeId) {
    return true;
  }
  if (!treeId.startsWith(`${rootContainerTreeId}.children.`)) {
    return false;
  }

  let currentPosition = getTreeArrayPosition(treeId);
  while (currentPosition?.targetParentTreeId) {
    const parentTreeId = currentPosition.targetParentTreeId;
    if (parentTreeId === rootContainerTreeId) {
      return true;
    }

    const parentNode = getSchemaNodeByTreeId(schema, parentTreeId);
    if (!ROOT_LEVEL_PASSTHROUGH_COMPONENT_TYPES.has(parentNode?.component ?? '')) {
      return false;
    }
    currentPosition = getTreeArrayPosition(parentTreeId);
  }

  return false;
}

export function resolveCanvasDropPosition(
  schema: PageSchema,
  target: SchemaNodeDropTarget,
  resolveContract: SchemaComponentContractResolver,
): {
  parentTreeId?: string;
  index: number;
} | undefined {
  if (target.placement === 'root' || !target.targetNodeSchemaId) {
    const rootContainerTreeId = getSingleBodyRootContainerTreeId(schema);
    if (rootContainerTreeId) {
      return {
        parentTreeId: rootContainerTreeId,
        index: getContainerNodeCount(schema, rootContainerTreeId),
      };
    }
    const bodyLength = Array.isArray(schema.body) ? schema.body.length : (schema.body ? 1 : 0);
    return { index: bodyLength };
  }

  const targetTreeId = getTreeIdBySchemaNodeId(schema, target.targetNodeSchemaId);
  if (!targetTreeId) {
    return undefined;
  }

  const targetNode = getSchemaNodeByTreeId(schema, targetTreeId);
  if (!targetNode) {
    return undefined;
  }

  if (target.placement === 'inside') {
    if (!canNodeAcceptChildren(targetNode, resolveContract)) {
      return undefined;
    }
    const childCount = Array.isArray(targetNode.children) ? targetNode.children.length : 0;
    return {
      parentTreeId: targetTreeId,
      index: childCount,
    };
  }

  const targetPosition = getTreeArrayPosition(targetTreeId);
  if (!targetPosition) {
    return undefined;
  }

  return {
    ...(targetPosition.targetParentTreeId ? { parentTreeId: targetPosition.targetParentTreeId } : {}),
    index: target.placement === 'before' ? targetPosition.index : targetPosition.index + 1,
  };
}
