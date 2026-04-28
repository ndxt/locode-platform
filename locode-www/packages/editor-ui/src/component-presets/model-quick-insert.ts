import {
  createSchemaNodeFromContract,
  type ComponentContract,
  type ContextValueSchema,
  type PageSchema,
  type PropValue,
  type SchemaNode,
} from '@shenbi/schema';
import { insertSchemaNodeAt } from '@shenbi/editor-core';

export interface ModelQuickInsertConfig {
  fileId: string;
  pageLabel?: string | undefined;
  targetPageSchema?: PageSchema | undefined;
}

export interface ModelQuickInsertParamPreview {
  key: string;
  schema?: ContextValueSchema | undefined;
  value: PropValue;
  source: 'params' | 'state' | 'default';
}

export interface ModelQuickInsertPreview {
  fileId: string;
  pageLabel: string;
  params: ModelQuickInsertParamPreview[];
}

export interface ModelQuickInsertApplyOptions extends ModelQuickInsertConfig {
  contract: ComponentContract;
  insertPosition: {
    parentTreeId?: string | undefined;
    index: number;
  };
}

export interface ModelQuickInsertApplyResult {
  schema: PageSchema;
  nodeId?: string | undefined;
  preview: ModelQuickInsertPreview;
}

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function getTargetParamKeys(targetPageSchema: PageSchema | undefined): string[] {
  const keys = new Set<string>();
  for (const key of Object.keys(targetPageSchema?.paramsSchema ?? {})) {
    keys.add(key);
  }
  for (const key of Object.keys(targetPageSchema?.params ?? {})) {
    keys.add(key);
  }
  return Array.from(keys);
}

function getDefaultParamValue(targetPageSchema: PageSchema | undefined, key: string): PropValue {
  const declared = targetPageSchema?.params?.[key];
  if (declared && typeof declared === 'object' && 'default' in declared) {
    return (declared as { default?: PropValue }).default ?? null;
  }
  if (declared !== undefined && typeof declared !== 'object') {
    return declared as PropValue;
  }
  return null;
}

function createParamPreview(
  pageSchema: PageSchema,
  targetPageSchema: PageSchema | undefined,
  key: string,
): ModelQuickInsertParamPreview {
  const schema = targetPageSchema?.paramsSchema?.[key];
  if (Object.prototype.hasOwnProperty.call(pageSchema.paramsSchema ?? {}, key)) {
    return { key, schema, value: `{{ params.${key} }}`, source: 'params' };
  }
  if (Object.prototype.hasOwnProperty.call(pageSchema.params ?? {}, key)) {
    return { key, schema, value: `{{ params.${key} }}`, source: 'params' };
  }
  if (Object.prototype.hasOwnProperty.call(pageSchema.state ?? {}, key)) {
    return { key, schema, value: `{{ state.${key} }}`, source: 'state' };
  }
  return { key, schema, value: getDefaultParamValue(targetPageSchema, key), source: 'default' };
}

export function createModelQuickInsertPreview(
  pageSchema: PageSchema,
  config: ModelQuickInsertConfig,
): ModelQuickInsertPreview {
  const targetParamKeys = getTargetParamKeys(config.targetPageSchema);
  return {
    fileId: config.fileId,
    pageLabel: config.pageLabel || config.targetPageSchema?.name || config.fileId,
    params: targetParamKeys.map((key) =>
      createParamPreview(pageSchema, config.targetPageSchema, key),
    ),
  };
}

function createModelNode(
  contract: ComponentContract,
  preview: ModelQuickInsertPreview,
): SchemaNode {
  const node = createSchemaNodeFromContract(contract);
  return {
    ...node,
    props: {
      ...(node.props ?? {}),
      fileId: preview.fileId,
      params: preview.params.reduce<Record<string, PropValue>>((acc, param) => {
        acc[param.key] = param.value;
        return acc;
      }, {}),
    },
  };
}

export function applyModelQuickInsertPreset(
  pageSchema: PageSchema,
  options: ModelQuickInsertApplyOptions,
): ModelQuickInsertApplyResult {
  const preview = createModelQuickInsertPreview(pageSchema, options);
  const modelNode = createModelNode(options.contract, preview);
  const schemaWithNode = insertSchemaNodeAt(
    pageSchema,
    modelNode,
    options.insertPosition.index,
    options.insertPosition.parentTreeId,
  );

  return {
    schema: deepClone(schemaWithNode),
    nodeId: modelNode.id,
    preview,
  };
}
