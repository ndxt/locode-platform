import {
  cloneContextValueSchema,
  createSchemaNodeFromContract,
  type ComponentContract,
  type ContextValueSchema,
  type MethodDef,
  type PageSchema,
  type SchemaNode,
  type StateFieldDef,
} from '@shenbi/schema';
import { insertSchemaNodeAt } from '@shenbi/editor-core';
import {
  createMetadataObjectContextSchema,
  getMetadataSchemaFields,
  type MetadataSchemaField,
} from '../panels/page-context-schema-presets';

export interface FormQuickInsertConfig {
  metadataSchema: ContextValueSchema;
  selectedFieldKeys: readonly string[];
}

export interface FormQuickInsertPreview {
  metadataFields: MetadataSchemaField[];
  selectedFields: MetadataSchemaField[];
  valuesSchema: ContextValueSchema;
  formBaseName: string;
  formDataStateName: string;
  loadMethodName: string;
  submitMethodName: string;
  formLabel: string;
}

export interface FormQuickInsertApplyOptions extends FormQuickInsertConfig {
  contract: ComponentContract;
  insertPosition: {
    parentTreeId?: string | undefined;
    index: number;
  };
}

export interface FormQuickInsertApplyResult {
  schema: PageSchema;
  nodeId?: string | undefined;
  preview: FormQuickInsertPreview;
}

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return `${trimmed.slice(0, 1).toLowerCase()}${trimmed.slice(1)}`;
  }
  const parts = trimmed
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return '';
  }
  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function toPascalIdentifier(value: string): string {
  const lowerCamel = toLowerCamelIdentifier(value);
  if (!lowerCamel) {
    return '';
  }
  return `${lowerCamel.slice(0, 1).toUpperCase()}${lowerCamel.slice(1)}`;
}

function isLikelyOpaqueIdentifier(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed)) {
    return true;
  }
  if (
    /^[A-Za-z0-9]{18,}$/.test(trimmed) &&
    /[a-z]/.test(trimmed) &&
    /[A-Z]/.test(trimmed) &&
    /\d/.test(trimmed)
  ) {
    return true;
  }
  return /^[A-Za-z0-9]{24,}$/.test(trimmed);
}

function getDescriptionValue(description: string | undefined, key: string): string | undefined {
  if (!description) {
    return undefined;
  }
  const match = description.match(new RegExp(`(?:^|;\\s*)${key}=([^;]+)`));
  return match?.[1]?.trim() || undefined;
}

function getIdentifierCandidates(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  const candidates: string[] = [];
  const parenthesizedMatches = value.matchAll(/\(([^()]+)\)/g);
  for (const match of parenthesizedMatches) {
    if (match[1]) {
      candidates.push(match[1]);
    }
  }
  const pathParts = value
    .split(/[/|]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (pathParts.length > 1) {
    candidates.push(...pathParts.reverse());
  }
  candidates.push(value);
  candidates.push(...value.split(/[,，;；\s]+/).reverse());
  return candidates.map((candidate) => candidate.trim()).filter(Boolean);
}

function resolveIdentifierCandidate(value: string | undefined, allowOpaque = false): string {
  for (const candidate of getIdentifierCandidates(value)) {
    if (!allowOpaque && isLikelyOpaqueIdentifier(candidate)) {
      continue;
    }
    const identifier = toLowerCamelIdentifier(candidate);
    if (identifier) {
      return identifier;
    }
  }
  return '';
}

function trimFormSuffix(value: string): string {
  if (value !== 'form' && value.endsWith('Form')) {
    return value.slice(0, -4);
  }
  if (value !== 'table' && value.endsWith('Table')) {
    return value.slice(0, -5);
  }
  return value;
}

function createStateBaseName(formBaseName: string): string {
  return formBaseName === 'form' ? 'formData' : `${formBaseName}FormData`;
}

function createLoadBaseName(formBaseName: string): string {
  const pascalName = toPascalIdentifier(formBaseName) || 'Form';
  return formBaseName === 'form' ? 'loadFormData' : `load${pascalName}FormData`;
}

function createSubmitBaseName(formBaseName: string): string {
  const pascalName = toPascalIdentifier(formBaseName) || 'Form';
  return formBaseName === 'form' ? 'handleFormSubmit' : `handle${pascalName}Submit`;
}

function ensureUniqueName(baseName: string, existingNames: ReadonlySet<string>): string {
  const fallback = baseName || 'form';
  if (!existingNames.has(fallback)) {
    return fallback;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${fallback}${index}`;
    if (!existingNames.has(candidate)) {
      return candidate;
    }
  }
  return `${fallback}${Date.now()}`;
}

function resolveFormBaseName(schema: ContextValueSchema): string {
  const sourceId = schema.source?.id;
  const sourceLabel = schema.source?.label;
  const sourceDescription = schema.source?.description;
  const baseName =
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'tableName')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'tableCode')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'name')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'code')) ||
    resolveIdentifierCandidate(sourceLabel) ||
    resolveIdentifierCandidate(schema.description) ||
    resolveIdentifierCandidate(sourceId);
  return trimFormSuffix(baseName || 'form');
}

function getFormLabel(schema: ContextValueSchema): string {
  return schema.source?.label ?? schema.description ?? schema.source?.id ?? '表单';
}

function getFieldLabel(field: MetadataSchemaField): string {
  return field.label ?? field.description ?? field.key;
}

function getFieldSearchText(field: MetadataSchemaField): string {
  return [field.key, field.label, field.description, field.schema.customType]
    .filter(Boolean)
    .join(' ');
}

function isDateLikeField(field: MetadataSchemaField): boolean {
  return /date|time|日期|时间/i.test(getFieldSearchText(field));
}

function toNodeIdPart(value: string): string {
  return (
    value
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'field'
  );
}

function createFieldNodeIds(formNodeId: string | undefined, field: MetadataSchemaField) {
  const baseId = formNodeId || 'form';
  const fieldIdPart = toNodeIdPart(field.key);
  return {
    itemId: `${baseId}-${fieldIdPart}-item`,
    controlId: `${baseId}-${fieldIdPart}-control`,
  };
}

function createControlNode(field: MetadataSchemaField, id: string): SchemaNode {
  const label = getFieldLabel(field);
  if (field.schema.customType === 'system:user') {
    return {
      id,
      component: 'UserPicker',
      props: { allowClear: true, placeholder: `请选择${label}` },
    };
  }
  if (field.schema.customType === 'system:unit') {
    return {
      id,
      component: 'UnitPicker',
      props: { allowClear: true, placeholder: `请选择${label}` },
    };
  }
  if (field.catalogCode && field.referenceKind === 'dictionary') {
    return {
      id,
      component: 'DictionaryPicker',
      props: {
        allowClear: true,
        catalogCode: field.catalogCode,
        placeholder: `请选择${label}`,
      },
    };
  }
  if (field.schema.enum && field.schema.enum.length > 0) {
    return {
      id,
      component: 'Select',
      props: {
        allowClear: true,
        placeholder: `请选择${label}`,
        options: field.schema.enum.map((value) => ({ label: String(value), value })),
      },
    };
  }
  if (field.schema.kind === 'boolean') {
    return {
      id,
      component: 'Switch',
    };
  }
  if (field.schema.kind === 'number') {
    return {
      id,
      component: 'InputNumber',
      props: {
        style: { width: '100%' },
        placeholder: `请输入${label}`,
      },
    };
  }
  if (isDateLikeField(field)) {
    return {
      id,
      component: 'DatePicker',
      props: {
        style: { width: '100%' },
        placeholder: `请选择${label}`,
      },
    };
  }
  return {
    id,
    component: 'Input',
    props: {
      allowClear: true,
      placeholder: `请输入${label}`,
    },
  };
}

function createFormItemNode(
  field: MetadataSchemaField,
  formNodeId: string | undefined,
): SchemaNode {
  const label = getFieldLabel(field);
  const ids = createFieldNodeIds(formNodeId, field);
  const control = createControlNode(field, ids.controlId);
  return {
    id: ids.itemId,
    component: 'Form.Item',
    props: {
      name: field.key,
      label,
      ...(field.schema.kind === 'boolean' ? { valuePropName: 'checked' } : {}),
      ...(field.required
        ? {
            rules: [
              {
                required: true,
                message:
                  field.schema.kind === 'boolean' || field.schema.enum
                    ? `请选择${label}`
                    : `请输入${label}`,
              },
            ],
          }
        : {}),
    },
    children: [control],
  };
}

function createFormNode(contract: ComponentContract, preview: FormQuickInsertPreview): SchemaNode {
  const node = createSchemaNodeFromContract(contract);
  return {
    ...node,
    props: {
      ...(node.props ?? {}),
      name: preview.formBaseName,
      layout: 'vertical',
      scrollToFirstError: true,
      initialValues: `{{ state.${preview.formDataStateName} }}`,
    },
    events: {
      onFinish: [
        {
          type: 'callMethod',
          name: preview.submitMethodName,
          params: {
            values: '{{ event }}',
          },
        },
      ],
    },
    children: preview.selectedFields.map((field) => createFormItemNode(field, node.id)),
  };
}

function createFormDataState(preview: FormQuickInsertPreview): StateFieldDef {
  return {
    type: 'object',
    default: {},
    schema: cloneContextValueSchema(preview.valuesSchema),
  };
}

function createLoadMethod(preview: FormQuickInsertPreview): MethodDef {
  return {
    params: [],
    body: [
      {
        type: 'callGateway',
        method: 'GET',
        gatewayFileId: '',
        params: {},
        data: '',
        onSuccess: [
          {
            type: 'setState',
            key: preview.formDataStateName,
            value: '{{ response?.data ?? response ?? {} }}',
          },
        ],
      },
    ],
  };
}

function createSubmitMethod(): MethodDef {
  return {
    params: ['values'],
    body: [{ type: 'message', level: 'success', content: '提交成功' }],
  };
}

export function createFormQuickInsertPreview(
  pageSchema: PageSchema,
  config: FormQuickInsertConfig,
): FormQuickInsertPreview {
  const metadataFields = getMetadataSchemaFields(config.metadataSchema);
  const selectedKeySet = new Set(config.selectedFieldKeys);
  const selectedFields = metadataFields.filter((field) => selectedKeySet.has(field.key));
  const selectedFieldKeys = selectedFields.map((field) => field.key);
  const valuesSchema = createMetadataObjectContextSchema(config.metadataSchema, selectedFieldKeys);
  const formBaseName = resolveFormBaseName(config.metadataSchema);
  const stateNames = new Set(Object.keys(pageSchema.state ?? {}));
  const methodNames = new Set(Object.keys(pageSchema.methods ?? {}));
  const formDataStateName = ensureUniqueName(createStateBaseName(formBaseName), stateNames);
  const loadMethodName = ensureUniqueName(createLoadBaseName(formBaseName), methodNames);
  const submitMethodName = ensureUniqueName(
    createSubmitBaseName(formBaseName),
    new Set([...methodNames, loadMethodName]),
  );

  return {
    metadataFields,
    selectedFields,
    valuesSchema: {
      ...cloneContextValueSchema(valuesSchema),
      typeRef: {
        kind: 'component-state',
        id: 'component-form-values',
        label: '表单数据',
        ...(valuesSchema.typeRef ? { params: { valuesTypeRef: valuesSchema.typeRef } } : {}),
      },
    },
    formBaseName,
    formDataStateName,
    loadMethodName,
    submitMethodName,
    formLabel: getFormLabel(config.metadataSchema),
  };
}

export function applyFormQuickInsertPreset(
  pageSchema: PageSchema,
  options: FormQuickInsertApplyOptions,
): FormQuickInsertApplyResult {
  const preview = createFormQuickInsertPreview(pageSchema, options);
  const formNode = createFormNode(options.contract, preview);
  const schemaWithNode = insertSchemaNodeAt(
    pageSchema,
    formNode,
    options.insertPosition.index,
    options.insertPosition.parentTreeId,
  );
  const nextSchema = deepClone(schemaWithNode);

  nextSchema.state = {
    ...(nextSchema.state ?? {}),
    [preview.formDataStateName]: createFormDataState(preview),
  };
  nextSchema.methods = {
    ...(nextSchema.methods ?? {}),
    [preview.loadMethodName]: createLoadMethod(preview),
    [preview.submitMethodName]: createSubmitMethod(),
  };

  return {
    schema: nextSchema,
    nodeId: formNode.id,
    preview,
  };
}
