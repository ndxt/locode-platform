import type {
  ActionChain,
  EventMetaDef,
  EventMetaItem,
  PageSchema,
  PropValue,
  SchemaNode,
} from '@shenbi/schema';

export interface EditorTreeNode {
  id: string;
  type: string;
  name: string;
  children?: EditorTreeNode[];
  isHidden?: boolean;
}

function deepCloneSchema(schema: PageSchema): PageSchema {
  if (typeof structuredClone === 'function') {
    return structuredClone(schema);
  }
  return JSON.parse(JSON.stringify(schema)) as PageSchema;
}

function isSchemaNode(value: unknown): value is SchemaNode {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as SchemaNode).component === 'string'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeAutoIdSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function createAutoNodeId(path: string): string {
  const normalized = sanitizeAutoIdSegment(path);
  return `__auto_${normalized || 'root'}`;
}

function collectExistingNodeIds(value: unknown, ids: Set<string>): void {
  if (isSchemaNode(value) && typeof value.id === 'string' && value.id.trim().length > 0) {
    ids.add(value.id.trim());
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectExistingNodeIds(item, ids));
    return;
  }

  if (isRecord(value)) {
    Object.values(value).forEach((item) => collectExistingNodeIds(item, ids));
  }
}

function schemaNeedsNodeIdNormalization(value: unknown, usedIds = new Set<string>()): boolean {
  let needsNormalization = false;

  if (isSchemaNode(value)) {
    const rawId = typeof value.id === 'string' ? value.id : '';
    const trimmedId = rawId.trim();
    if (!trimmedId || trimmedId !== rawId || usedIds.has(trimmedId)) {
      needsNormalization = true;
    } else {
      usedIds.add(trimmedId);
    }
  }

  if (Array.isArray(value)) {
    return (
      value.some((item) => schemaNeedsNodeIdNormalization(item, usedIds)) || needsNormalization
    );
  }

  if (isRecord(value)) {
    return (
      Object.values(value).some((item) => schemaNeedsNodeIdNormalization(item, usedIds)) ||
      needsNormalization
    );
  }

  return needsNormalization;
}

function resolveUniqueAutoNodeId(
  path: string,
  usedIds: Set<string>,
  reservedIds: Set<string>,
): string {
  const baseId = createAutoNodeId(path);
  if (!usedIds.has(baseId) && !reservedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }

  let index = 2;
  let nextId = `${baseId}_${index}`;
  while (usedIds.has(nextId) || reservedIds.has(nextId)) {
    index += 1;
    nextId = `${baseId}_${index}`;
  }
  usedIds.add(nextId);
  return nextId;
}

function normalizeSchemaNodeId(
  node: SchemaNode,
  path: string,
  usedIds: Set<string>,
  reservedIds: Set<string>,
): string {
  const rawId = typeof node.id === 'string' ? node.id.trim() : '';
  if (rawId && !usedIds.has(rawId)) {
    node.id = rawId;
    usedIds.add(rawId);
    return rawId;
  }

  node.id = resolveUniqueAutoNodeId(path, usedIds, reservedIds);
  return node.id;
}

function normalizeNodeArrayIds(
  nodes: unknown,
  path: string,
  usedIds: Set<string>,
  reservedIds: Set<string>,
): void {
  if (!Array.isArray(nodes)) {
    return;
  }

  nodes.forEach((item, index) => {
    if (isSchemaNode(item)) {
      normalizeSchemaNodeIds(item, `${path}.${index}`, usedIds, reservedIds);
    }
  });
}

function normalizePropSchemaNodeIds(
  value: unknown,
  path: string,
  usedIds: Set<string>,
  reservedIds: Set<string>,
): void {
  if (isSchemaNode(value)) {
    normalizeSchemaNodeIds(value, path, usedIds, reservedIds);
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      normalizePropSchemaNodeIds(item, `${path}.${index}`, usedIds, reservedIds),
    );
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    normalizePropSchemaNodeIds(child, `${path}.${key}`, usedIds, reservedIds);
  }
}

function normalizeColumnRenderIds(
  columns: unknown,
  path: string,
  usedIds: Set<string>,
  reservedIds: Set<string>,
): void {
  const normalizedColumns = normalizeColumnsValue(columns);
  if (!normalizedColumns) {
    return;
  }

  normalizedColumns.forEach((column, index) => {
    if (isSchemaNode(column.render)) {
      normalizeSchemaNodeIds(column.render, `${path}.${index}.render`, usedIds, reservedIds);
    }
    if (isSchemaNode(column.editRender)) {
      normalizeSchemaNodeIds(
        column.editRender,
        `${path}.${index}.editRender`,
        usedIds,
        reservedIds,
      );
    }
  });
}

function normalizeSchemaNodeIds(
  node: SchemaNode,
  path: string,
  usedIds: Set<string>,
  reservedIds: Set<string>,
): void {
  const rawId = typeof node.id === 'string' ? node.id.trim() : '';
  const hasUniqueExplicitId = Boolean(rawId && !usedIds.has(rawId));
  normalizeSchemaNodeId(node, path, usedIds, reservedIds);
  const childPathBase = hasUniqueExplicitId ? (node.id ?? path) : path;

  normalizeNodeArrayIds(node.children, `${childPathBase}.children`, usedIds, reservedIds);

  if (isRecord(node.slots)) {
    for (const [slotName, slotValue] of Object.entries(node.slots)) {
      normalizePropSchemaNodeIds(
        slotValue,
        `${childPathBase}.slots.${slotName}`,
        usedIds,
        reservedIds,
      );
    }
  }

  if (isRecord(node.props)) {
    for (const [propName, propValue] of Object.entries(node.props)) {
      if (propName === 'columns') {
        continue;
      }
      normalizePropSchemaNodeIds(
        propValue,
        `${childPathBase}.props.${propName}`,
        usedIds,
        reservedIds,
      );
    }
    normalizeColumnRenderIds(node.props.columns, `${childPathBase}.columns`, usedIds, reservedIds);
  }

  normalizeColumnRenderIds(node.columns, `${childPathBase}.columns`, usedIds, reservedIds);

  if (isSchemaNode(node.errorBoundary?.fallback)) {
    normalizeSchemaNodeIds(
      node.errorBoundary.fallback,
      `${childPathBase}.errorBoundary.fallback`,
      usedIds,
      reservedIds,
    );
  }
}

function isColumnLike(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false;
  }

  return ['title', 'dataIndex', 'key', 'render', 'editRender'].some((key) =>
    Object.prototype.hasOwnProperty.call(value, key),
  );
}

function normalizeColumnsValue(value: unknown) {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }

  return isColumnLike(value) ? [value] : undefined;
}

function getNodeColumnEntries(node: SchemaNode, nodePath: string) {
  const entries: Array<{ column: Record<string, unknown>; path: string }> = [];

  const directColumns = normalizeColumnsValue(node.columns);
  if (directColumns) {
    directColumns.forEach((column, index) => {
      entries.push({ column, path: `${nodePath}.columns.${index}` });
    });
  }

  const propColumns =
    node.props && typeof node.props === 'object' && !Array.isArray(node.props)
      ? (node.props as Record<string, unknown>).columns
      : undefined;
  const normalizedPropColumns = normalizeColumnsValue(propColumns);
  if (normalizedPropColumns) {
    normalizedPropColumns.forEach((column, index) => {
      entries.push({ column, path: `${nodePath}.props.columns.${index}` });
    });
  }

  collectChildColumnEntries(node.children, `${nodePath}.children`, entries);

  return entries;
}

function collectChildColumnEntries(
  children: unknown,
  path: string,
  entries: Array<{ column: Record<string, unknown>; path: string }>,
): void {
  if (isRecord(children) && typeof children.component !== 'string') {
    const wrappedColumns = normalizeColumnsValue(children.columns);
    if (wrappedColumns) {
      wrappedColumns.forEach((column, index) => {
        entries.push({
          column,
          path: Array.isArray(children.columns) ? `${path}.columns.${index}` : `${path}.columns`,
        });
      });
    }

    if (isColumnLike(children)) {
      entries.push({ column: children, path });
    }
    return;
  }

  if (!Array.isArray(children)) {
    return;
  }

  children.forEach((child, childIndex) => {
    if (!isRecord(child) || typeof child.component === 'string') {
      return;
    }

    const childPath = `${path}.${childIndex}`;
    const wrappedColumns = normalizeColumnsValue(child.columns);
    if (wrappedColumns) {
      wrappedColumns.forEach((column, columnIndex) => {
        entries.push({
          column,
          path: Array.isArray(child.columns)
            ? `${childPath}.columns.${columnIndex}`
            : `${childPath}.columns`,
        });
      });
    }

    if (isColumnLike(child)) {
      entries.push({ column: child, path: childPath });
    }
  });
}

function getNodeLabel(node: SchemaNode): string {
  if (typeof node.id === 'string' && node.id.trim().length > 0) {
    return `${node.id} (${node.component})`;
  }
  return node.component;
}

export function normalizePageSchemaNodeIds(schema: PageSchema): PageSchema {
  if (!schemaNeedsNodeIdNormalization(schema)) {
    return schema;
  }

  const nextSchema = deepCloneSchema(schema);
  const usedIds = new Set<string>();
  const reservedIds = new Set<string>();
  collectExistingNodeIds(schema, reservedIds);

  if (Array.isArray(nextSchema.body)) {
    nextSchema.body.forEach((node, index) => {
      if (isSchemaNode(node)) {
        normalizeSchemaNodeIds(node, `body.${index}`, usedIds, reservedIds);
      }
    });
  } else if (isSchemaNode(nextSchema.body)) {
    normalizeSchemaNodeIds(nextSchema.body, 'body', usedIds, reservedIds);
  }

  if (Array.isArray(nextSchema.dialogs)) {
    nextSchema.dialogs.forEach((node, index) => {
      if (isSchemaNode(node)) {
        normalizeSchemaNodeIds(node, `dialogs.${index}`, usedIds, reservedIds);
      }
    });
  }

  return nextSchema;
}

function buildTreeNode(node: SchemaNode, path: string): EditorTreeNode {
  const children = Array.isArray(node.children)
    ? node.children
        .filter((child): child is SchemaNode => isSchemaNode(child))
        .map((child, index) => buildTreeNode(child, `${path}.children.${index}`))
    : [];

  const columnEntries = getNodeColumnEntries(node, path);
  if (columnEntries.length > 0) {
    columnEntries.forEach(({ column: col, path: colPath }, index) => {
      const colChildren: EditorTreeNode[] = [];

      if (isSchemaNode(col.render)) {
        colChildren.push(buildTreeNode(col.render, `${colPath}.render`));
      }
      if (isSchemaNode(col.editRender)) {
        colChildren.push(buildTreeNode(col.editRender, `${colPath}.editRender`));
      }

      const rawTitle = col.title ?? col.dataIndex ?? `列 ${index}`;
      children.push({
        id: colPath,
        type: 'Column',
        name: typeof rawTitle === 'string' ? rawTitle : `列 ${index}`,
        isHidden: false,
        ...(colChildren.length > 0 ? { children: colChildren } : {}),
      });
    });
  }

  const treeNode: EditorTreeNode = {
    id: path,
    type: node.component,
    name: getNodeLabel(node),
    isHidden: node.show === false,
  };
  if (children.length > 0) {
    treeNode.children = children;
  }
  return treeNode;
}

function findTreePathBySchemaId(
  node: SchemaNode,
  path: string,
  schemaNodeId: string,
): string | undefined {
  if (node.id === schemaNodeId) {
    return path;
  }

  const columnEntries = getNodeColumnEntries(node, path);
  if (columnEntries.length > 0) {
    for (let index = 0; index < columnEntries.length; index += 1) {
      const { column: col, path: colPath } = columnEntries[index]!;
      if (!col) continue;
      if (isSchemaNode(col.render)) {
        const matched = findTreePathBySchemaId(col.render, `${colPath}.render`, schemaNodeId);
        if (matched) return matched;
      }
      if (isSchemaNode(col.editRender)) {
        const matched = findTreePathBySchemaId(
          col.editRender,
          `${colPath}.editRender`,
          schemaNodeId,
        );
        if (matched) return matched;
      }
    }
  }

  if (Array.isArray(node.children)) {
    for (let index = 0; index < node.children.length; index += 1) {
      const child = node.children[index];
      if (!isSchemaNode(child)) {
        continue;
      }
      const matched = findTreePathBySchemaId(child, `${path}.children.${index}`, schemaNodeId);
      if (matched) {
        return matched;
      }
    }
  }

  return undefined;
}

export function buildEditorTree(schema: PageSchema): EditorTreeNode[] {
  const treeNodes: EditorTreeNode[] = [];

  if (Array.isArray(schema.body)) {
    schema.body.forEach((node, index) => {
      if (isSchemaNode(node)) {
        treeNodes.push(buildTreeNode(node, `body.${index}`));
      }
    });
  } else if (isSchemaNode(schema.body)) {
    treeNodes.push(buildTreeNode(schema.body, 'body'));
  }

  if (Array.isArray(schema.dialogs)) {
    schema.dialogs.forEach((node, index) => {
      if (isSchemaNode(node)) {
        treeNodes.push(buildTreeNode(node, `dialogs.${index}`));
      }
    });
  }

  return treeNodes;
}

function getValueByPath(root: unknown, path: string): unknown {
  const tokens = path.split('.').filter(Boolean);
  let current: unknown = root;
  for (const token of tokens) {
    if (Array.isArray(current)) {
      const index = Number(token);
      if (!Number.isInteger(index)) {
        return undefined;
      }
      current = current[index];
      continue;
    }

    if (!current || typeof current !== 'object') {
      return undefined;
    }

    current = (current as Record<string, unknown>)[token];
  }
  return current;
}

function getRootContainer(
  schema: PageSchema,
  container: 'body' | 'dialogs',
): SchemaNode[] | undefined {
  if (container === 'body') {
    if (Array.isArray(schema.body)) {
      return schema.body;
    }
    schema.body = isSchemaNode(schema.body) ? [schema.body] : [];
    return schema.body;
  }

  if (!Array.isArray(schema.dialogs)) {
    schema.dialogs = [];
  }
  return schema.dialogs;
}

function getNodeChildrenContainer(
  node: SchemaNode,
  createIfMissing = false,
): SchemaNode[] | undefined {
  if (Array.isArray(node.children)) {
    return node.children as SchemaNode[];
  }
  if (node.children === undefined && createIfMissing) {
    node.children = [];
    return node.children as SchemaNode[];
  }
  return undefined;
}

function clampIndex(index: number, length: number): number {
  if (index < 0) {
    return 0;
  }
  if (index > length) {
    return length;
  }
  return index;
}

function getParentArrayInfo(treeId: string): { parentPath: string; index: number } | undefined {
  const tokens = treeId.split('.').filter(Boolean);
  const lastToken = tokens[tokens.length - 1];
  const index = Number(lastToken);
  if (!Number.isInteger(index)) {
    return undefined;
  }
  return {
    parentPath: tokens.slice(0, -1).join('.'),
    index,
  };
}

export function getSchemaNodeByTreeId(schema: PageSchema, treeId?: string): SchemaNode | undefined {
  if (!treeId) {
    return undefined;
  }
  const node = getValueByPath(schema, treeId);
  return isSchemaNode(node) ? node : undefined;
}

export function appendSchemaNode(
  schema: PageSchema,
  node: SchemaNode,
  parentTreeId?: string,
): PageSchema {
  const nextSchema = deepCloneSchema(schema);

  if (!parentTreeId) {
    const body = getRootContainer(nextSchema, 'body');
    body?.push(node);
    return nextSchema;
  }

  if (parentTreeId === 'dialogs') {
    const dialogs = getRootContainer(nextSchema, 'dialogs');
    dialogs?.push(node);
    return nextSchema;
  }

  if (parentTreeId.includes('.columns.')) {
    const isRenderSlot = parentTreeId.endsWith('.render') || parentTreeId.endsWith('.editRender');
    const isColumnNode = !Number.isNaN(Number(parentTreeId.split('.').pop()));

    if (isRenderSlot || isColumnNode) {
      const colTreeId = isRenderSlot
        ? parentTreeId.split('.').slice(0, -1).join('.')
        : parentTreeId;
      const column = getValueByPath(nextSchema, colTreeId) as Record<string, unknown>;

      if (column && typeof column === 'object') {
        const slotName = isRenderSlot ? parentTreeId.split('.').pop()! : 'render';
        const existingNode = column[slotName];

        if (!existingNode) {
          column[slotName] = node;
          return nextSchema;
        }

        if (isSchemaNode(existingNode)) {
          if (existingNode.component === 'Space' || existingNode.component === 'Container') {
            existingNode.children = Array.isArray(existingNode.children)
              ? existingNode.children
              : [];
            (existingNode.children as SchemaNode[]).push(node);
          } else {
            column[slotName] = {
              id: `node-${Math.random().toString(36).slice(2, 10)}`,
              component: 'Space',
              props: { wrap: true, size: 'small' },
              children: [existingNode, node],
            } as SchemaNode;
          }
          return nextSchema;
        }
      }
    }
  }

  const parentNode = getSchemaNodeByTreeId(nextSchema, parentTreeId);
  if (!parentNode) {
    return schema;
  }

  const children = getNodeChildrenContainer(parentNode, true);
  if (!children) {
    return schema;
  }
  children.push(node);
  return nextSchema;
}

export function insertSchemaNodeAt(
  schema: PageSchema,
  node: SchemaNode,
  index: number,
  parentTreeId?: string,
): PageSchema {
  const nextSchema = deepCloneSchema(schema);

  if (!parentTreeId) {
    const body = getRootContainer(nextSchema, 'body');
    if (!body) {
      return schema;
    }
    body.splice(clampIndex(index, body.length), 0, node);
    return nextSchema;
  }

  if (parentTreeId === 'dialogs') {
    const dialogs = getRootContainer(nextSchema, 'dialogs');
    if (!dialogs) {
      return schema;
    }
    dialogs.splice(clampIndex(index, dialogs.length), 0, node);
    return nextSchema;
  }

  if (parentTreeId.includes('.columns.')) {
    const isRenderSlot = parentTreeId.endsWith('.render') || parentTreeId.endsWith('.editRender');
    const isColumnNode = !Number.isNaN(Number(parentTreeId.split('.').pop()));

    if (isRenderSlot || isColumnNode) {
      const colTreeId = isRenderSlot
        ? parentTreeId.split('.').slice(0, -1).join('.')
        : parentTreeId;
      const column = getValueByPath(nextSchema, colTreeId) as Record<string, unknown>;

      if (column && typeof column === 'object') {
        const slotName = isRenderSlot ? parentTreeId.split('.').pop()! : 'render';
        const existingNode = column[slotName];

        if (!existingNode) {
          column[slotName] = node;
          return nextSchema;
        }

        if (isSchemaNode(existingNode)) {
          if (existingNode.component === 'Space' || existingNode.component === 'Container') {
            existingNode.children = Array.isArray(existingNode.children)
              ? existingNode.children
              : [];
            const targetIdx = clampIndex(index, existingNode.children.length);
            (existingNode.children as SchemaNode[]).splice(targetIdx, 0, node);
          } else {
            const children = index <= 0 ? [node, existingNode] : [existingNode, node];
            column[slotName] = {
              id: `node-${Math.random().toString(36).slice(2, 10)}`,
              component: 'Space',
              props: { wrap: true, size: 'small' },
              children,
            } as SchemaNode;
          }
          return nextSchema;
        }
      }
    }
  }

  const parentNode = getSchemaNodeByTreeId(nextSchema, parentTreeId);
  if (!parentNode) {
    return schema;
  }

  const children = getNodeChildrenContainer(parentNode, true);
  if (!children) {
    return schema;
  }
  children.splice(clampIndex(index, children.length), 0, node);
  return nextSchema;
}

export function removeSchemaNode(schema: PageSchema, treeId: string | undefined): PageSchema {
  if (!treeId) {
    return schema;
  }

  const nextSchema = deepCloneSchema(schema);

  if (treeId === 'body' && isSchemaNode(nextSchema.body)) {
    nextSchema.body = [];
    return nextSchema;
  }

  const tokens = treeId.split('.').filter(Boolean);
  const lastToken = tokens[tokens.length - 1];
  const parentPath = tokens.slice(0, -1).join('.');

  if (lastToken === 'render' || lastToken === 'editRender') {
    const parentValue = getValueByPath(nextSchema, parentPath);
    if (parentValue && typeof parentValue === 'object') {
      delete (parentValue as Record<string, unknown>)[lastToken];
      return nextSchema;
    }
    return schema;
  }

  const index = Number(lastToken);
  if (!Number.isInteger(index)) {
    return schema;
  }

  const parentValue = getValueByPath(nextSchema, parentPath);
  if (!Array.isArray(parentValue) || index < 0 || index >= parentValue.length) {
    return schema;
  }

  parentValue.splice(index, 1);
  return nextSchema;
}

export function moveSchemaNode(
  schema: PageSchema,
  sourceTreeId: string | undefined,
  targetParentTreeId: string | undefined,
  targetIndex: number,
): PageSchema {
  if (!sourceTreeId) {
    return schema;
  }

  const nextSchema = deepCloneSchema(schema);

  const tokens = sourceTreeId.split('.').filter(Boolean);
  const lastToken = tokens[tokens.length - 1];
  let movedNode: SchemaNode | undefined;

  // 1. Extract the node
  if (lastToken === 'render' || lastToken === 'editRender') {
    const parentPath = tokens.slice(0, -1).join('.');
    const parentValue = getValueByPath(nextSchema, parentPath);
    if (parentValue && typeof parentValue === 'object') {
      const parentRecord = parentValue as Record<string, unknown>;
      const candidate = parentRecord[lastToken];
      movedNode = isSchemaNode(candidate) ? candidate : undefined;
      delete parentRecord[lastToken];
    }
  } else {
    const sourceInfo = getParentArrayInfo(sourceTreeId);
    if (!sourceInfo) {
      return schema;
    }
    const sourceContainer = getValueByPath(nextSchema, sourceInfo.parentPath);
    if (
      Array.isArray(sourceContainer) &&
      sourceInfo.index >= 0 &&
      sourceInfo.index < sourceContainer.length
    ) {
      movedNode = sourceContainer.splice(sourceInfo.index, 1)[0] as SchemaNode;
    }
  }

  if (!isSchemaNode(movedNode)) {
    return schema;
  }

  // 2. Insert the node using updated insert logic
  // We determine whether the source and target containers are the same to adjust index if dragging forward
  let finalTargetIndex = targetIndex;
  if (lastToken !== 'render' && lastToken !== 'editRender') {
    const sourceInfo = getParentArrayInfo(sourceTreeId);
    if (
      sourceInfo &&
      targetParentTreeId === sourceInfo.parentPath &&
      sourceInfo.index < targetIndex
    ) {
      finalTargetIndex = targetIndex - 1;
    }
  }

  return insertSchemaNodeAt(nextSchema, movedNode, finalTargetIndex, targetParentTreeId);
}

export function getTreeIdBySchemaNodeId(
  schema: PageSchema,
  schemaNodeId: string | undefined,
): string | undefined {
  if (!schemaNodeId) {
    return undefined;
  }

  if (schemaNodeId.startsWith('__COLUMN_RENDER_')) {
    const data = schemaNodeId.substring(16);
    const lastUnderscore = data.lastIndexOf('_');
    if (lastUnderscore !== -1) {
      const tableId = data.slice(0, lastUnderscore);
      const colIdx = data.slice(lastUnderscore + 1);
      const tableTreeId = getTreeIdBySchemaNodeId(schema, tableId);
      if (tableTreeId) {
        return `${tableTreeId}.columns.${colIdx}.render`;
      }
    }
  }

  // 编译器自动生成的列 render 节点 ID：__col_render_{tableId}_{colIndex}
  if (schemaNodeId.startsWith('__col_render_')) {
    const data = schemaNodeId.substring(13); // '__col_render_'.length
    const lastUnderscore = data.lastIndexOf('_');
    if (lastUnderscore !== -1) {
      const tableId = data.slice(0, lastUnderscore);
      const colIdx = data.slice(lastUnderscore + 1);
      const tableTreeId = getTreeIdBySchemaNodeId(schema, tableId);
      if (tableTreeId) {
        return `${tableTreeId}.columns.${colIdx}.render`;
      }
    }
  }

  // 编译器自动生成的列 editRender 节点 ID：__col_editrender_{tableId}_{colIndex}
  if (schemaNodeId.startsWith('__col_editrender_')) {
    const data = schemaNodeId.substring(17); // '__col_editrender_'.length
    const lastUnderscore = data.lastIndexOf('_');
    if (lastUnderscore !== -1) {
      const tableId = data.slice(0, lastUnderscore);
      const colIdx = data.slice(lastUnderscore + 1);
      const tableTreeId = getTreeIdBySchemaNodeId(schema, tableId);
      if (tableTreeId) {
        return `${tableTreeId}.columns.${colIdx}.editRender`;
      }
    }
  }

  if (
    (schemaNodeId.startsWith('body') || schemaNodeId.startsWith('dialogs')) &&
    schemaNodeId.includes('.')
  ) {
    return schemaNodeId;
  }

  if (Array.isArray(schema.body)) {
    for (let index = 0; index < schema.body.length; index += 1) {
      const node = schema.body[index];
      if (!isSchemaNode(node)) {
        continue;
      }
      const matched = findTreePathBySchemaId(node, `body.${index}`, schemaNodeId);
      if (matched) {
        return matched;
      }
    }
  } else if (isSchemaNode(schema.body)) {
    const matched = findTreePathBySchemaId(schema.body, 'body', schemaNodeId);
    if (matched) {
      return matched;
    }
  }

  if (Array.isArray(schema.dialogs)) {
    for (let index = 0; index < schema.dialogs.length; index += 1) {
      const node = schema.dialogs[index];
      if (!isSchemaNode(node)) {
        continue;
      }
      const matched = findTreePathBySchemaId(node, `dialogs.${index}`, schemaNodeId);
      if (matched) {
        return matched;
      }
    }
  }

  return undefined;
}

/** Compare only changed values; shared subtrees terminate immediately. */
function patchValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) &&
        patchValuesEqual(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
        ),
    )
  );
}

function commitNodePatch(
  schema: PageSchema,
  treeId: string,
  original: SchemaNode,
  node: SchemaNode,
): PageSchema {
  if (patchValuesEqual(original, node)) return schema;
  const tokens = treeId.split('.').filter(Boolean);
  const replace = (value: unknown, index: number): unknown => {
    if (index === tokens.length) return node;
    const key = tokens[index]!;
    const container = value as Record<string, unknown>;
    const copy = Array.isArray(value) ? [...value] : { ...container };
    Object.defineProperty(copy, key, {
      value: replace(container[key], index + 1),
      enumerable: true,
      configurable: true,
      writable: true,
    });
    return copy;
  };
  return replace(schema, 0) as PageSchema;
}

export function patchSchemaNodeProps(
  schema: PageSchema,
  treeId: string | undefined,
  patch: Record<string, unknown>,
): PageSchema {
  if (!treeId || Object.keys(patch).length === 0) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  const currentProps: Record<string, PropValue> =
    node.props && typeof node.props === 'object' && !Array.isArray(node.props)
      ? (node.props as Record<string, PropValue>)
      : {};

  node.props = {
    ...currentProps,
    ...(patch as Record<string, PropValue>),
  };

  return commitNodePatch(schema, treeId, originalNode, node);
}

export function patchSchemaNodeChildren(
  schema: PageSchema,
  treeId: string | undefined,
  children: unknown,
): PageSchema {
  if (!treeId) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  if (children === undefined) {
    delete node.children;
  } else {
    node.children = children as SchemaNode['children'];
  }

  return commitNodePatch(schema, treeId, originalNode, node);
}

export function patchSchemaNodeEvents(
  schema: PageSchema,
  treeId: string | undefined,
  patch: Record<string, unknown>,
): PageSchema {
  if (!treeId || Object.keys(patch).length === 0) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  const currentEvents: Record<string, ActionChain> =
    node.events && typeof node.events === 'object' && !Array.isArray(node.events)
      ? (node.events as Record<string, ActionChain>)
      : {};

  const nextEvents: Record<string, ActionChain> = {
    ...currentEvents,
    ...(patch as Record<string, ActionChain>),
  };
  node.events = nextEvents;

  return commitNodePatch(schema, treeId, originalNode, node);
}

export function patchSchemaNodeEventMeta(
  schema: PageSchema,
  treeId: string | undefined,
  patch: Record<string, unknown>,
): PageSchema {
  if (!treeId || Object.keys(patch).length === 0) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  const currentEventMeta: EventMetaDef =
    node.eventMeta && typeof node.eventMeta === 'object' && !Array.isArray(node.eventMeta)
      ? node.eventMeta
      : {};
  const nextEventMeta: EventMetaDef = { ...currentEventMeta };

  for (const [eventName, meta] of Object.entries(patch)) {
    if (meta == null) {
      delete nextEventMeta[eventName];
      continue;
    }
    if (!isRecord(meta)) {
      continue;
    }
    nextEventMeta[eventName] = {
      ...(currentEventMeta[eventName] ?? {}),
      ...(meta as EventMetaItem),
    };
  }

  if (Object.keys(nextEventMeta).length === 0) {
    delete node.eventMeta;
  } else {
    node.eventMeta = nextEventMeta;
  }

  return commitNodePatch(schema, treeId, originalNode, node);
}

export function patchSchemaNodeStyle(
  schema: PageSchema,
  treeId: string | undefined,
  patch: Record<string, unknown>,
): PageSchema {
  if (!treeId || Object.keys(patch).length === 0) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  if (Object.prototype.hasOwnProperty.call(patch, 'style')) {
    const nextStyle = patch.style;
    if (nextStyle == null) {
      delete node.style;
    } else {
      node.style = nextStyle as SchemaNode['style'];
    }
  }

  return commitNodePatch(schema, treeId, originalNode, node);
}

export function patchSchemaNodeLogic(
  schema: PageSchema,
  treeId: string | undefined,
  patch: Record<string, unknown>,
): PageSchema {
  if (!treeId || Object.keys(patch).length === 0) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  const keys: Array<'if' | 'show' | 'loop'> = ['if', 'show', 'loop'];
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) {
      continue;
    }
    const value = patch[key];
    if (value == null) {
      delete node[key];
      continue;
    }
    (node as Record<string, unknown>)[key] = value;
  }

  return commitNodePatch(schema, treeId, originalNode, node);
}

export function patchSchemaNodeColumns(
  schema: PageSchema,
  treeId: string | undefined,
  columns: unknown,
): PageSchema {
  if (!treeId) {
    return schema;
  }

  const originalNode = getSchemaNodeByTreeId(schema, treeId);
  if (!originalNode) return schema;
  const node = { ...originalNode };

  if (columns == null) {
    delete node.columns;
    return commitNodePatch(schema, treeId, originalNode, node);
  }

  if (!Array.isArray(columns)) {
    return schema;
  }

  node.columns = columns as NonNullable<SchemaNode['columns']>;
  return commitNodePatch(schema, treeId, originalNode, node);
}

export function getDefaultSelectedNodeId(treeNodes: EditorTreeNode[]): string | undefined {
  return treeNodes[0]?.id;
}

export function getAncestorChain(
  treeNodes: EditorTreeNode[],
  treeId: string | undefined,
): { id: string; label: string }[] {
  if (!treeId) {
    return [];
  }

  const path: { id: string; label: string }[] = [];

  function walk(nodes: EditorTreeNode[]): boolean {
    for (const node of nodes) {
      if (node.id === treeId) {
        path.push({ id: node.id, label: node.type });
        return true;
      }
      if (node.children && node.children.length > 0) {
        if (walk(node.children)) {
          path.unshift({ id: node.id, label: node.type });
          return true;
        }
      }
    }
    return false;
  }

  walk(treeNodes);
  return path;
}
