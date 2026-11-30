#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const LOCODE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']);
const TIMELINE_TEXT_PATTERN = /动态|日志|记录|进展|审批意见|history|log|record|progress/i;

function fixedListViewport() {
  return { mode: 'fixed', width: 1200, height: 800 };
}

function contentAutoViewport() {
  return { mode: 'content', widthMode: 'fill' };
}

function usage() {
  console.error(
    [
      'Usage: node generate-page-template.mjs --spec <spec.json> [--out <page.json>]',
      '',
      'Spec fields:',
      '  pageKind: "list" | "form" | "detail"',
      '  pageId: actual stable backend page id',
      '  entityName: business object display name',
      '  apis: { query?, detail?, save?, delete? } where values are api ids or { id, method }',
      '  primaryKey?: metadata propertyName used by params, rowKey, detail, save, and delete',
      '  paramsSchema?: native declarations for list filters, create prefill or the record key; params?: real defaults',
      '  navigationMode?: "dialog" | "route"; route opens form/detail pages with navigate',
      '  defaultSorter?: { sort|field: string, order: "asc" | "desc" | "ascend" | "descend" }',
      '  fields: [{ propertyName?, name|columnName, label, type?, searchable?, sortable?, table?, form?, detail?, required?, width?, options?, reference?: { kind, catalogCode?, displayPropertyName?, pickerKind?, props? } }]',
      '  metadata propertyName is the runtime field key; column names are physical metadata names',
    ].join('\n'),
  );
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === '--help' || item === '-h') args.help = true;
    else if (item === '--spec') args.spec = argv[++index];
    else if (item === '--out') args.out = argv[++index];
    else throw new Error(`Unknown argument: ${item}`);
  }
  return args;
}

function readSpec(specPath) {
  if (!specPath) {
    const input = fs.readFileSync(0, 'utf8').trim();
    if (!input) throw new Error('Missing --spec and empty stdin');
    return JSON.parse(input);
  }
  return JSON.parse(fs.readFileSync(path.resolve(specPath), 'utf8'));
}

function assertLocodeId(label, value) {
  if (!LOCODE_ID_PATTERN.test(value ?? '')) {
    throw new Error(
      `${label} must be a stable backend id containing only letters, digits, underscores or hyphens; generate new ids with id_generate`,
    );
  }
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeIdPart(value, fallback) {
  const text = String(value ?? '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return text || fallback;
}

function uniqueIdFactory(prefix) {
  const used = new Set();
  return (raw) => {
    const base = sanitizeIdPart(raw, prefix);
    let value = base;
    let index = 2;
    while (used.has(value)) {
      value = `${base}-${index}`;
      index += 1;
    }
    used.add(value);
    return value;
  };
}

function toRuntimeFieldName(value) {
  const text = String(value ?? '').trim();
  if (!text) return text;
  const parts = text
    .replace(/^[`"']+|[`"']+$/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) return text;
  return parts
    .map((part, index) => {
      const lower = part.toLowerCase();
      return index === 0 ? lower : `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
    })
    .join('');
}

function pickStringField(object, keys) {
  for (const key of keys) {
    const value = object[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function sameStringValue(left, right) {
  return typeof left === 'string' && typeof right === 'string' && left.trim() === right.trim();
}

function normalizeKind(spec) {
  const kind = spec.pageKind ?? spec.kind ?? spec.type;
  if (!['list', 'form', 'detail'].includes(kind)) {
    throw new Error('pageKind must be "list", "form", or "detail"');
  }
  return kind;
}

function normalizeField(field, index, primaryKey, rawPrimaryKey) {
  const physicalName = pickStringField(field, ['columnName', 'name']);
  const runtimeName = pickStringField(field, [
    'propertyName',
    'propName',
    'fieldName',
    'fieldCode',
    'javaFieldName',
    'javaName',
    'attrName',
    'attributeName',
    'entityField',
    'entityFieldName',
    'key',
    'dataIndex',
  ]);
  const rawName = runtimeName ?? physicalName;
  if (typeof rawName !== 'string' || !rawName.trim()) {
    throw new Error(`fields[${index}].name is required`);
  }
  const name = runtimeName ?? toRuntimeFieldName(rawName);
  const label = field.label ?? field.title ?? physicalName ?? rawName;
  const type = field.type ?? field.valueType ?? 'string';
  const isPrimaryKey =
    name === primaryKey ||
    sameStringValue(physicalName, rawPrimaryKey) ||
    sameStringValue(rawName, rawPrimaryKey) ||
    sameStringValue(physicalName, field.primaryKeyName) ||
    sameStringValue(rawName, field.primaryKeyName) ||
    field.primaryKey === true;
  const reference = normalizeFieldReference(field, name);
  return {
    ...field,
    rawName,
    physicalName,
    name,
    label,
    type,
    isPrimaryKey,
    ...(reference ? { reference } : {}),
  };
}

function normalizeFieldReference(field, propertyName) {
  const rawReference = isObject(field.reference) ? field.reference : {};
  const referenceType = String(field.referenceType ?? rawReference.type ?? '').trim();
  const referenceData = pickStringField(field, ['referenceData']);
  let kind = pickStringField(rawReference, ['kind']) ?? pickStringField(field, ['referenceKind']);
  if (!kind && referenceType === '1') {
    kind = isJsonReferenceData(referenceData)
      ? 'json'
      : referenceData === 'userCode'
        ? 'user'
        : referenceData === 'unitCode'
          ? 'unit'
          : 'dictionary';
  } else if (!kind && referenceType === '2') {
    kind = 'json';
  } else if (!kind && referenceType === '3') {
    kind = 'sql';
  } else if (!kind && referenceType === '4') {
    kind = 'compound-dictionary';
  }
  const aliases = {
    dict: 'dictionary',
    personnel: 'user',
    organization: 'unit',
    'dictionary-multiple': 'compound-dictionary',
  };
  kind = aliases[kind] ?? kind;
  if (!['dictionary', 'user', 'unit', 'json', 'sql', 'compound-dictionary'].includes(kind)) {
    return undefined;
  }
  const explicitPickerKind =
    pickStringField(field, ['pickerKind']) ?? pickStringField(rawReference, ['pickerKind']);
  const pickerKind = ['unit-user', 'unitUser', 'organization-user'].includes(explicitPickerKind)
    ? 'unit-user'
    : kind;
  const catalogCode =
    pickStringField(rawReference, ['catalogCode']) ??
    (['dictionary', 'user', 'unit'].includes(kind)
      ? (referenceData ?? (kind === 'user' ? 'userCode' : kind === 'unit' ? 'unitCode' : undefined))
      : undefined);
  const explicitDisplayPropertyName =
    pickStringField(rawReference, ['displayPropertyName']) ??
    pickStringField(field, ['displayPropertyName', 'displayField']);
  const hasDerivedDisplay =
    ['dictionary', 'user', 'unit', 'sql'].includes(kind) || referenceType === '2';
  const displayPropertyName =
    explicitDisplayPropertyName ?? (hasDerivedDisplay ? `${propertyName}Desc` : undefined);
  return {
    ...rawReference,
    kind,
    pickerKind,
    ...(catalogCode ? { catalogCode } : {}),
    ...(displayPropertyName ? { displayPropertyName } : {}),
    ...(kind === 'compound-dictionary' || rawReference.multiple === true || field.multiple === true
      ? { multiple: true }
      : {}),
  };
}

function isJsonReferenceData(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

function normalizeSpec(spec) {
  const pageKind = normalizeKind(spec);
  const pageId = spec.pageId ?? spec.id;
  assertLocodeId('pageId', pageId);
  const entityName = spec.entityName ?? spec.entity ?? spec.name ?? '业务对象';
  const rawPrimaryKey = spec.primaryKey ?? 'id';
  const primaryKey = toRuntimeFieldName(rawPrimaryKey);
  const fields = asArray(spec.fields).map((field, index) =>
    normalizeField(field, index, primaryKey, rawPrimaryKey),
  );
  if (fields.length === 0) throw new Error('fields must contain at least one field');
  const runtimePrimaryKey = fields.find((field) => field.isPrimaryKey)?.name ?? primaryKey;
  const apis = spec.apis ?? {};
  return {
    ...spec,
    pageKind,
    pageId,
    entityName,
    primaryKey: runtimePrimaryKey,
    pageName: spec.pageName ?? spec.name,
    fields,
    apis,
    operations: asArray(spec.operations),
    embedMode: spec.embedMode ?? spec.mode ?? 'standalone',
    navigationMode: spec.navigationMode ?? spec.openMode ?? 'dialog',
  };
}

function normalizeApiMethod(label, value, fallback = 'GET') {
  const raw = value ?? fallback;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error(`${label}.method must be a non-empty HTTP method`);
  }
  const method = raw.trim().toUpperCase();
  if (!HTTP_METHODS.has(method)) {
    throw new Error(`${label}.method must be one of ${[...HTTP_METHODS].join(', ')}`);
  }
  return method;
}

function prepareEntryParameters(spec) {
  if (spec.paramsSchema !== undefined && !isObject(spec.paramsSchema))
    throw new Error('paramsSchema must map parameter names to native field declarations');
  const schema = { ...spec.paramsSchema };
  const fields =
    spec.pageKind === 'detail'
      ? []
      : visibleFields(
          spec.fields,
          spec.pageKind === 'list' ? 'searchable' : 'form',
          spec.primaryKey,
        );
  const hasRecordKey =
    spec.pageKind === 'detail' ||
    (spec.pageKind === 'form' && Boolean(optionalApi(spec, 'detail')));
  if (hasRecordKey) {
    const keyField = spec.fields.find((field) => field.isPrimaryKey);
    schema[spec.primaryKey] = {
      kind: keyField?.type === 'number' ? 'number' : 'string',
      ...schema[spec.primaryKey],
      description:
        pickStringField(schema[spec.primaryKey] ?? {}, ['description']) ??
        pickStringField(keyField ?? {}, ['description']) ??
        `${spec.pageKind === 'form' ? '编辑时传入的' : '详情记录'}${keyField?.label ?? spec.primaryKey}`,
      required: spec.pageKind === 'detail',
    };
  }
  const optionState = {};
  const names = [];
  for (const [name, declaration] of Object.entries(schema)) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) ||
      ['constructor', 'prototype'].includes(name) ||
      !isObject(declaration) ||
      typeof declaration.kind !== 'string'
    )
      throw new Error(`Invalid native paramsSchema declaration for ${name}`);
    if (hasRecordKey && name === spec.primaryKey) {
      if (
        !['string', 'number'].includes(declaration.kind) ||
        declaration.enumFromState !== undefined
      )
        throw new Error(`paramsSchema.${name} must describe the record key as a string or number`);
      continue;
    }
    const field = fields.find((item) => item.name === name);
    if (!field) throw new Error(`paramsSchema.${name} must match a visible ${spec.pageKind} input`);
    if (typeof declaration.description !== 'string' || !declaration.description.trim())
      schema[name] = {
        ...declaration,
        description:
          pickStringField(field, ['description']) ??
          `${spec.pageKind === 'list' ? '打开列表时筛选' : '新建时预填'}${field.label}`,
      };
    if (
      spec.pageKind === 'list' &&
      ['pagination', 'sorter', 'filters', 'pageNo', 'pageSize', 'sort', 'order'].includes(name)
    )
      throw new Error(`paramsSchema.${name} conflicts with a generated query parameter`);
    field.entryKind = declaration.kind;
    if (declaration.enumFromState !== undefined) {
      const key = declaration.enumFromState;
      if (
        !['string', 'number'].includes(declaration.kind) ||
        typeof key !== 'string' ||
        !/^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key) ||
        Object.hasOwn(optionState, key) ||
        declaration.enum !== undefined ||
        !Array.isArray(field.options) ||
        !field.options.length ||
        (field.component && field.component !== 'Select') ||
        field.reference
      )
        throw new Error(
          `paramsSchema.${name}.enumFromState needs a distinct state key and static Select options`,
        );
      optionState[key] = { type: 'array', default: field.options };
      field.optionStateKey = key;
    }
    names.push(name);
  }
  if (
    spec.params !== undefined &&
    (!isObject(spec.params) ||
      Object.keys(spec.params).some(
        (name) => !Object.hasOwn(schema, name) || (hasRecordKey && name === spec.primaryKey),
      ))
  )
    throw new Error(
      'params defaults must belong to declared input fields; supply a record key at opening',
    );
  const values = names.map(
    (name) => `params.${name} === undefined ? {} : { ${name}: params.${name} }`,
  );
  return {
    schema,
    optionState,
    values: values.length ? `{{ Object.assign({}, ${values.join(', ')}) }}` : undefined,
  };
}

function hasRecordKeyExpression(spec) {
  return `{{ params.${spec.primaryKey} != null && params.${spec.primaryKey} !== '' }}`;
}

function normalizeApiRef(spec, name, { required = false, defaultMethod = 'GET' } = {}) {
  const value = spec.apis?.[name];
  if (value === undefined || value === null || value === '') {
    if (required) throw new Error(`apis.${name} is required`);
    return undefined;
  }

  if (typeof value === 'string') {
    assertLocodeId(`apis.${name}`, value);
    return { id: value, method: normalizeApiMethod(`apis.${name}`, undefined, defaultMethod) };
  }

  if (isObject(value)) {
    const id = value.id ?? value.gatewayFileId ?? value.fileId;
    assertLocodeId(`apis.${name}.id`, id);
    return {
      id,
      method: normalizeApiMethod(`apis.${name}`, value.method ?? value.httpMethod, defaultMethod),
    };
  }

  throw new Error(`apis.${name} must be an api id string or { id, method } object`);
}

function requireApi(spec, name, defaultMethod = 'GET') {
  return normalizeApiRef(spec, name, { required: true, defaultMethod });
}

function optionalApi(spec, name, defaultMethod = 'GET') {
  return normalizeApiRef(spec, name, { defaultMethod });
}

function gatewayAction(api, fields = {}) {
  const action = {
    type: 'callGateway',
    gatewayFileId: api.id,
  };
  if (api.method && api.method !== 'GET') action.method = api.method;
  return { ...action, ...fields };
}

function hasOperation(spec, name) {
  if (spec.operations.includes(name)) return true;
  if (name === 'add') return Boolean(spec.formPageId && optionalApi(spec, 'save'));
  if (name === 'edit') return Boolean(spec.formPageId && optionalApi(spec, 'save'));
  if (name === 'view') return Boolean(spec.detailPageId);
  if (name === 'delete') return Boolean(optionalApi(spec, 'delete'));
  return false;
}

function usesRouteNavigation(spec) {
  return ['route', 'page', 'navigate', 'pageRoute'].includes(spec.navigationMode);
}

function primaryKeyParamObject(spec, source = `params.${spec.primaryKey}`) {
  return `{ ${JSON.stringify(spec.primaryKey)}: ${source} }`;
}

function primaryKeyParamExpression(spec, source = `params.${spec.primaryKey}`) {
  return `{{ ${primaryKeyParamObject(spec, source)} }}`;
}

function routeQueryForRecord(spec) {
  return { [spec.primaryKey]: `{{ params.record.${spec.primaryKey} }}` };
}

function routeTargetForRecord(pageId, spec) {
  const primaryKeyPayload = routeQueryForRecord(spec);
  return {
    pageId,
    query: primaryKeyPayload,
    params: primaryKeyPayload,
  };
}

function fieldDefaultValue(field) {
  if (field.defaultValue !== undefined) return field.defaultValue;
  if (field.default !== undefined) return field.default;
  if (field.initialValue !== undefined) return field.initialValue;
  if (field.defaultVal !== undefined) return field.defaultVal;
  return undefined;
}

function hasFieldDefault(field) {
  return fieldDefaultValue(field) !== undefined;
}

function isRequiredField(field) {
  return (
    field.required === true ||
    field.notNull === true ||
    field.nullable === false ||
    field.isNullable === false ||
    field.nullable === 'N' ||
    field.nullable === 'NO'
  );
}

function normalizedFieldName(field) {
  return String(field.name ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase();
}

function isCreateAuditField(field) {
  return /^(addtime|createtime|createdat|createdtime|createddate)$/.test(
    normalizedFieldName(field),
  );
}

function isUpdateAuditField(field) {
  return /^(updatetime|modifytime|modifiedtime|updatedat|updatedtime|updateddate)$/.test(
    normalizedFieldName(field),
  );
}

function sqlDateTimeNowExpression() {
  return "new Date().toISOString().slice(0, 19).replace('T', ' ')";
}

function jsLiteral(value) {
  if (
    typeof value === 'string' &&
    /^(current_timestamp|current time|now\(\)|sysdate)$/i.test(value.trim())
  ) {
    return sqlDateTimeNowExpression();
  }
  return JSON.stringify(value);
}

function defaultExpressionForHiddenField(field, phase) {
  if (phase === 'create' && hasFieldDefault(field)) return jsLiteral(fieldDefaultValue(field));
  if (phase === 'create' && (isCreateAuditField(field) || isUpdateAuditField(field))) {
    return sqlDateTimeNowExpression();
  }
  if (phase === 'update' && isUpdateAuditField(field)) return sqlDateTimeNowExpression();
  return undefined;
}

function collectHiddenDefaults(spec, formFields, phase) {
  const formNames = new Set(formFields.map((field) => field.name));
  const defaults = [];
  for (const field of spec.fields) {
    if (field.isPrimaryKey || formNames.has(field.name)) continue;
    if (!isRequiredField(field)) continue;
    const expression = defaultExpressionForHiddenField(field, phase);
    if (!expression && phase === 'update') continue;
    if (!expression) {
      throw new Error(
        `field ${field.name} is required but hidden from the form; expose it or provide defaultValue`,
      );
    }
    defaults.push([field.name, expression]);
  }
  return defaults;
}

function jsObjectFromEntries(entries) {
  if (entries.length === 0) return '{}';
  return `{ ${entries.map(([key, value]) => `${JSON.stringify(key)}: ${value}`).join(', ')} }`;
}

function buildSaveDataExpression(spec, formFields) {
  const createDefaults = jsObjectFromEntries(collectHiddenDefaults(spec, formFields, 'create'));
  const updateDefaults = jsObjectFromEntries(collectHiddenDefaults(spec, formFields, 'update'));
  const primaryKeyPatch = primaryKeyParamObject(
    spec,
    `state.recordId ?? params.${spec.primaryKey}`,
  );
  return `{{ Object.assign({}, state.isEdit ? {} : ${createDefaults}, params.values, state.isEdit ? ${primaryKeyPatch} : {}, state.isEdit ? ${updateDefaults} : {}) }}`;
}

function visibleFields(fields, area, primaryKey) {
  return fields.filter((field) => {
    if (field[area] === false || field[`hiddenIn${capitalize(area)}`] === true) return false;
    if (area === 'table')
      return field.table === true || (!field.isPrimaryKey && field.table !== false);
    if (area === 'searchable') return field.searchable === true || field.search === true;
    if (area === 'form')
      return field.form === true || (!field.isPrimaryKey && field.form !== false);
    if (area === 'detail')
      return field.detail === true || (!field.isPrimaryKey && field.detail !== false);
    return field.name !== primaryKey;
  });
}

function capitalize(value) {
  return String(value).charAt(0).toUpperCase() + String(value).slice(1);
}

function inputComponentFor(field, id) {
  const common = { id };
  if (field.optionStateKey)
    return {
      ...common,
      component: 'Select',
      props: {
        placeholder: `请选择${field.label}`,
        allowClear: true,
        ...field.props,
        options: `{{ state.${field.optionStateKey} }}`,
      },
    };
  if (field.component) return { ...common, component: field.component, props: field.props ?? {} };
  if (field.reference) {
    const componentByKind = {
      dictionary: 'DictionaryPicker',
      user: 'UserPicker',
      unit: 'UnitPicker',
      'unit-user': 'UnitUserPicker',
    };
    const component = componentByKind[field.reference.pickerKind];
    if (!component) {
      return {
        ...common,
        component: 'Select',
        props: {
          placeholder: `请选择${field.label}`,
          allowClear: true,
          options: asArray(field.options),
        },
      };
    }
    const referenceProps = isObject(field.reference.props) ? field.reference.props : {};
    return {
      ...common,
      component,
      props: {
        placeholder: `请选择${field.label}`,
        allowClear: true,
        showSearch: true,
        ...(field.reference.kind === 'dictionary'
          ? { catalogCode: field.reference.catalogCode }
          : {}),
        ...(field.reference.multiple ? { mode: 'multiple' } : {}),
        ...referenceProps,
      },
    };
  }
  if (field.type === 'select' || Array.isArray(field.options)) {
    return {
      ...common,
      component: 'Select',
      props: {
        placeholder: `请选择${field.label}`,
        allowClear: true,
        options: asArray(field.options),
      },
    };
  }
  if (field.type === 'date') {
    return {
      ...common,
      component: 'DatePicker',
      props: { placeholder: `请选择${field.label}`, style: { width: '100%' } },
    };
  }
  if (field.type === 'dateRange') {
    return {
      ...common,
      component: 'DatePicker.RangePicker',
      props: { style: { width: '100%' } },
    };
  }
  if (field.type === 'number') {
    return {
      ...common,
      component: 'InputNumber',
      props: { placeholder: `请输入${field.label}`, style: { width: '100%' } },
    };
  }
  if (field.type === 'boolean') {
    return { ...common, component: 'Switch', props: {} };
  }
  return {
    ...common,
    component: 'Input',
    props: { placeholder: `请输入${field.label}`, allowClear: true },
  };
}

function formItemFor(field, makeId, { search = false } = {}) {
  const props = { label: field.label, name: field.name };
  if (field.required && !search) {
    props.required = true;
  }
  if (field.type === 'boolean') props.valuePropName = 'checked';
  const itemId = makeId(`${search ? 'filter' : 'field'}-${field.name}`);
  const input = inputComponentFor(field, makeId(`${field.name}-input`));
  if (field.entryKind && ['DatePicker', 'DatePicker.RangePicker'].includes(input.component)) {
    const range = input.component === 'DatePicker.RangePicker';
    if (field.entryKind !== (range ? 'array' : 'string'))
      throw new Error(
        `Date input ${field.name} expects ${range ? 'an array' : 'a string'} in paramsSchema`,
      );
    props.getValueProps = {
      type: 'JSFunction',
      params: ['value'],
      body: range
        ? 'return { value: Array.isArray(value) ? value.map(item => item ? utils.dayjs(item) : null) : null };'
        : 'return { value: value ? utils.dayjs(value) : null };',
    };
    props.getValueFromEvent = {
      type: 'JSFunction',
      params: ['date', 'text'],
      body: 'return date == null ? null : text;',
    };
  }
  return {
    id: itemId,
    component: 'Form.Item',
    props,
    children: [input],
  };
}

function tableColumnFor(field) {
  const displayFieldName = field.reference?.displayPropertyName ?? field.name;
  const column = {
    title: field.label,
    dataIndex: displayFieldName,
    key: field.name,
    width: field.width ?? inferColumnWidth(field),
  };
  if (isSortableField(field)) column.sorter = true;
  const defaultSortOrder = normalizeAntdSortOrder(
    field.defaultSortOrder ?? field.defaultOrder ?? field.sortOrder,
  );
  if (field.defaultSort === true && !column.sorter) column.sorter = true;
  if (defaultSortOrder) {
    column.sorter = true;
    column.defaultSortOrder = defaultSortOrder;
  }
  if (field.fixed) column.fixed = field.fixed;
  if (field.ellipsis !== false) column.ellipsis = true;
  return column;
}

function isSortableField(field) {
  return (
    field.sortable === true ||
    field.sorter === true ||
    field.defaultSort === true ||
    field.defaultSortOrder !== undefined ||
    field.defaultOrder !== undefined
  );
}

function normalizeBackendSortOrder(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (text === 'asc' || text === 'ascend' || text === 'ascending') return 'asc';
  if (text === 'desc' || text === 'descend' || text === 'descending') return 'desc';
  return '';
}

function normalizeAntdSortOrder(value) {
  const backendOrder = normalizeBackendSortOrder(value);
  if (backendOrder === 'asc') return 'ascend';
  if (backendOrder === 'desc') return 'descend';
  return undefined;
}

function isOperationColumn(column) {
  return typeof column?.title === 'string' && column.title.includes('操作');
}

function normalizeDefaultSorter(spec) {
  const explicit = spec.defaultSorter ?? spec.defaultSort;
  const explicitField = isObject(explicit)
    ? pickStringField(explicit, ['sort', 'field', 'dataIndex', 'key', 'name'])
    : typeof explicit === 'string'
      ? explicit
      : undefined;
  const explicitOrder = isObject(explicit)
    ? (explicit.order ?? explicit.direction ?? explicit.sortOrder)
    : (spec.defaultOrder ?? spec.defaultSortOrder);

  if (explicitField) {
    const targetName = toRuntimeFieldName(explicitField);
    const field = spec.fields.find(
      (item) =>
        item.name === explicitField ||
        item.name === targetName ||
        item.rawName === explicitField ||
        item.physicalName === explicitField,
    );
    const sort = field?.name ?? targetName;
    const backendOrder = normalizeBackendSortOrder(explicitOrder || 'desc');
    return backendOrder
      ? { sort, order: backendOrder, antdOrder: normalizeAntdSortOrder(backendOrder) }
      : null;
  }

  const field = spec.fields.find(
    (item) =>
      item.defaultSort === true ||
      item.defaultSortOrder !== undefined ||
      item.defaultOrder !== undefined ||
      item.sortOrder !== undefined,
  );
  if (!field) return null;
  const backendOrder = normalizeBackendSortOrder(
    field.defaultSortOrder ?? field.defaultOrder ?? field.sortOrder ?? 'desc',
  );
  return backendOrder
    ? { sort: field.name, order: backendOrder, antdOrder: normalizeAntdSortOrder(backendOrder) }
    : null;
}

function inferColumnWidth(field) {
  if (field.type === 'date') return 140;
  if (field.type === 'datetime') return 170;
  if (field.type === 'number') return 120;
  if (field.type === 'boolean') return 100;
  return Math.max(120, Math.min(220, String(field.label).length * 18 + 80));
}

function actionColumn(operations, makeId, spec) {
  const buttons = [];
  if (operations.has('view')) {
    buttons.push({
      id: makeId('btn-view-row'),
      component: 'Button',
      props: { type: 'link', size: 'small' },
      events: {
        onClick: [
          { type: 'callMethod', name: 'handleViewDetail', params: { record: '{{ record }}' } },
        ],
      },
      children: '详情',
    });
  }
  if (operations.has('edit')) {
    buttons.push({
      id: makeId('btn-edit-row'),
      component: 'Button',
      props: { type: 'link', size: 'small' },
      events: {
        onClick: [
          { type: 'callMethod', name: 'handleEditRow', params: { record: '{{ record }}' } },
        ],
      },
      children: '编辑',
    });
  }
  if (operations.has('delete')) {
    buttons.push({
      id: makeId('confirm-delete-row'),
      component: 'Popconfirm',
      props: {
        title: '删除确认',
        description: `{{ '确认删除该${spec.entityName}？' }}`,
        okText: '删除',
        cancelText: '取消',
        okButtonProps: { danger: true },
        placement: 'topRight',
      },
      events: {
        onConfirm: [
          { type: 'callMethod', name: 'handleDeleteRow', params: { record: '{{ record }}' } },
        ],
      },
      children: [
        {
          id: makeId('btn-delete-row'),
          component: 'Button',
          props: { type: 'link', size: 'small', danger: true },
          children: '删除',
        },
      ],
    });
  }
  if (buttons.length === 0) return undefined;
  return {
    title: '操作',
    key: 'actions',
    fixed: 'right',
    width: buttons.length >= 3 ? 180 : 128,
    render: {
      id: makeId('table-row-actions'),
      component: 'Space',
      props: { size: 4 },
      children: buttons,
    },
  };
}

function generateListPage(spec) {
  const makeId = uniqueIdFactory('node');
  const queryApi = requireApi(spec, 'query', 'GET');
  const deleteApi = optionalApi(spec, 'delete', 'POST');
  const routeMode = usesRouteNavigation(spec);
  const operations = new Set(
    ['view', 'edit', 'delete', 'add', 'batchDelete'].filter((name) => hasOperation(spec, name)),
  );
  if ((operations.has('add') || operations.has('edit')) && !spec.formPageId) {
    throw new Error('formPageId is required when list operations include add or edit');
  }
  if (operations.has('view') && !spec.detailPageId) {
    throw new Error('detailPageId is required when list operations include view');
  }
  if ((operations.has('add') || operations.has('edit')) && spec.formPageId) {
    assertLocodeId('formPageId', spec.formPageId);
  }
  if (operations.has('view') && spec.detailPageId) {
    assertLocodeId('detailPageId', spec.detailPageId);
  }
  if ((operations.has('delete') || operations.has('batchDelete')) && !deleteApi) {
    throw new Error('apis.delete is required when list operations include delete or batchDelete');
  }
  const searchFields = visibleFields(spec.fields, 'searchable', spec.primaryKey);
  const tableFields = visibleFields(spec.fields, 'table', spec.primaryKey);
  const defaultSorter = normalizeDefaultSorter(spec);
  const columns = tableFields.map(tableColumnFor);
  if (defaultSorter) {
    const defaultColumn = columns.find(
      (column) =>
        !isOperationColumn(column) &&
        (column.dataIndex === defaultSorter.sort ||
          column.key === defaultSorter.sort ||
          column.field === defaultSorter.sort),
    );
    if (defaultColumn) {
      defaultColumn.sorter = true;
      defaultColumn.defaultSortOrder = defaultSorter.antdOrder;
    }
  }
  const opColumn = actionColumn(operations, makeId, spec);
  if (opColumn) columns.push(opColumn);

  const state = {
    loading: { type: 'boolean', default: false },
    tableData: { type: 'array', default: [] },
    pagination: {
      type: 'object',
      default: { pageNo: 1, pageSize: spec.pageSize ?? 20, totalRows: 0 },
    },
    sorter: {
      type: 'object',
      default: defaultSorter
        ? { sort: defaultSorter.sort, order: defaultSorter.order }
        : { sort: '', order: '' },
    },
    filterValues: { type: 'object', default: {} },
  };
  if (operations.has('batchDelete')) {
    state.selectedRowKeys = { type: 'array', default: [] };
    state.selectedRows = { type: 'array', default: [] };
  }

  const methods = {
    query: {
      params: ['filters', 'pagination', 'sorter'],
      body: [
        { type: 'setState', key: 'loading', value: true },
        gatewayAction(queryApi, {
          params:
            '{{ Object.assign({}, params.filters || state.filterValues, { pageNo: (params.pagination || state.pagination).pageNo, pageSize: (params.pagination || state.pagination).pageSize }, ((params.sorter || state.sorter).sort && (params.sorter || state.sorter).order ? { sort: (params.sorter || state.sorter).sort, order: (params.sorter || state.sorter).order } : {})) }}',
          onSuccess: [
            {
              type: 'setState',
              key: 'tableData',
              value: '{{ response.objList || response.list || [] }}',
            },
            {
              type: 'setState',
              key: 'pagination',
              value:
                '{{ Object.assign({}, state.pagination, params.pagination || {}, response.pageDesc || {}) }}',
            },
          ],
          onError: [
            { type: 'message', level: 'error', content: "{{ '查询失败: ' + error.message }}" },
          ],
          onFinally: [{ type: 'setState', key: 'loading', value: false }],
        }),
      ],
    },
    handleSearch: {
      params: ['values'],
      body: [
        { type: 'setState', key: 'filterValues', value: '{{ params.values || {} }}' },
        {
          type: 'setState',
          key: 'pagination',
          value: '{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}',
        },
        {
          type: 'callMethod',
          name: 'query',
          params: {
            filters: '{{ params.values || {} }}',
            pagination: '{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}',
          },
        },
      ],
    },
    handleReset: {
      params: [],
      body: [
        ...(searchFields.length > 0 ? [{ type: 'resetForm', formRef: 'search-form' }] : []),
        { type: 'setState', key: 'filterValues', value: {} },
        {
          type: 'setState',
          key: 'pagination',
          value: '{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}',
        },
        {
          type: 'callMethod',
          name: 'query',
          params: {
            filters: {},
            pagination: '{{ Object.assign({}, state.pagination, { pageNo: 1 }) }}',
          },
        },
      ],
    },
    handleTableChange: {
      params: ['pagination', 'filters', 'sorter', 'extra'],
      body: [
        {
          type: 'setState',
          key: 'pagination',
          value:
            '{{ Object.assign({}, state.pagination, { pageNo: params.pagination.current, pageSize: params.pagination.pageSize }) }}',
        },
        {
          type: 'setState',
          key: 'sorter',
          value:
            "{{ params.sorter && (params.sorter.columnKey || params.sorter.field) && params.sorter.order ? { sort: params.sorter.columnKey || params.sorter.field, order: params.sorter.order === 'ascend' ? 'asc' : params.sorter.order === 'descend' ? 'desc' : params.sorter.order } : { sort: '', order: '' } }}",
        },
        {
          type: 'callMethod',
          name: 'query',
          params: {
            filters: '{{ state.filterValues }}',
            pagination:
              '{{ Object.assign({}, state.pagination, { pageNo: params.pagination.current, pageSize: params.pagination.pageSize }) }}',
            sorter:
              "{{ params.sorter && (params.sorter.columnKey || params.sorter.field) && params.sorter.order ? { sort: params.sorter.columnKey || params.sorter.field, order: params.sorter.order === 'ascend' ? 'asc' : params.sorter.order === 'descend' ? 'desc' : params.sorter.order } : { sort: '', order: '' } }}",
          },
        },
      ],
    },
  };

  if (operations.has('add')) {
    methods.handleOpenForm = {
      params: [],
      body: routeMode
        ? [{ type: 'navigate', to: { pageId: spec.formPageId, query: {} } }]
        : [{ type: 'modal', id: 'record-form', open: true, payload: {} }],
    };
  }
  if (operations.has('edit')) {
    methods.handleEditRow = {
      params: ['record'],
      body: routeMode
        ? [{ type: 'navigate', to: routeTargetForRecord(spec.formPageId, spec) }]
        : [
            {
              type: 'modal',
              id: 'record-form',
              open: true,
              payload: primaryKeyParamExpression(spec, `params.record.${spec.primaryKey}`),
            },
          ],
    };
  }
  if (operations.has('view')) {
    methods.handleViewDetail = {
      params: ['record'],
      body: routeMode
        ? [
            {
              type: 'navigate',
              to: routeTargetForRecord(spec.detailPageId, spec),
            },
          ]
        : [
            {
              type: 'drawer',
              id: 'record-detail',
              open: true,
              payload: primaryKeyParamExpression(spec, `params.record.${spec.primaryKey}`),
            },
          ],
    };
  }
  if (operations.has('delete')) {
    const deletePayloadField =
      deleteApi.method === 'POST' || deleteApi.method === 'PUT' ? 'data' : 'params';
    methods.handleDeleteRow = {
      params: ['record'],
      body: [
        gatewayAction(deleteApi, {
          [deletePayloadField]: primaryKeyParamExpression(spec, `params.record.${spec.primaryKey}`),
          onSuccess: [
            { type: 'message', level: 'success', content: '删除成功' },
            { type: 'callMethod', name: 'query' },
          ],
        }),
      ],
    };
  }
  if (operations.has('batchDelete')) {
    const batchDeletePayloadField =
      deleteApi.method === 'POST' || deleteApi.method === 'PUT' ? 'data' : 'params';
    methods.handleBatchDelete = {
      params: [],
      body: [
        {
          type: 'condition',
          if: '{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}',
          then: [{ type: 'message', level: 'warning', content: '请先选择要删除的数据' }],
          else: [
            gatewayAction(deleteApi, {
              [batchDeletePayloadField]: `{{ (state.selectedRows || []).map(function(row) { return ${primaryKeyParamObject(
                spec,
                `row.${spec.primaryKey}`,
              )}; }) }}`,
              onSuccess: [
                { type: 'message', level: 'success', content: '批量删除成功' },
                { type: 'setState', key: 'selectedRowKeys', value: [] },
                { type: 'setState', key: 'selectedRows', value: [] },
                { type: 'callMethod', name: 'query' },
              ],
            }),
          ],
        },
      ],
    };
  }

  const toolbarActions = [];
  if (operations.has('add')) {
    toolbarActions.push({
      id: makeId('btn-add'),
      component: 'Button',
      props: { type: 'primary' },
      events: { onClick: [{ type: 'callMethod', name: 'handleOpenForm' }] },
      children: '新增',
    });
  }
  if (operations.has('batchDelete')) {
    const disabledExpr = '{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}';
    toolbarActions.push({
      id: makeId('confirm-batch-delete'),
      component: 'Popconfirm',
      props: {
        title: '批量删除确认',
        description:
          "{{ '确认删除已选择的 ' + (state.selectedRowKeys || []).length + ' 条记录？' }}",
        okText: '删除',
        cancelText: '取消',
        okButtonProps: { danger: true },
        placement: 'topRight',
        disabled: disabledExpr,
      },
      events: { onConfirm: [{ type: 'callMethod', name: 'handleBatchDelete' }] },
      children: [
        {
          id: makeId('btn-batch-delete'),
          component: 'Button',
          props: {
            danger: true,
            disabled: disabledExpr,
          },
          children: '批量删除',
        },
      ],
    });
  }

  const tableProps = {
    rowKey: spec.primaryKey,
    dataSource: '{{ state.tableData }}',
    loading: '{{ state.loading }}',
    columns,
    size: 'small',
    tableLayout: 'fixed',
    className: 'shenbi-runtime-table-fill',
    style: {
      width: '100%',
      height: '100%',
      flex: '1 1 0%',
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    },
    scroll: { x: 'max-content', y: 'calc(100% - 56px)' },
    pagination: {
      current: '{{ state.pagination.pageNo }}',
      pageSize: '{{ state.pagination.pageSize }}',
      total: '{{ state.pagination.totalRows }}',
    },
  };
  const tableEvents = {
    onChange: [
      {
        type: 'callMethod',
        name: 'handleTableChange',
        params: {
          pagination: '{{ event[0] }}',
          filters: '{{ event[1] }}',
          sorter: '{{ event[2] }}',
          extra: '{{ event[3] }}',
        },
      },
    ],
  };
  if (operations.has('batchDelete')) {
    tableProps.rowSelection = { selectedRowKeys: '{{ state.selectedRowKeys }}' };
    tableEvents['rowSelection.onChange'] = [
      { type: 'setState', key: 'selectedRowKeys', value: '{{ event[0] }}' },
      { type: 'setState', key: 'selectedRows', value: '{{ event[1] }}' },
    ];
  }

  const children = [];
  if (searchFields.length > 0) {
    children.push({
      id: 'search-card',
      component: 'Card',
      props: {
        size: 'small',
        variant: 'borderless',
        style: {
          width: '100%',
          flex: '0 0 auto',
          borderRadius: 8,
          border: '1px solid #edf0f5',
        },
      },
      children: [
        {
          id: 'search-form',
          component: 'Form',
          props: {
            layout: 'vertical',
            initialValues: '{{ state.filterValues }}',
            style: { width: '100%' },
          },
          events: {
            onFinish: [
              { type: 'callMethod', name: 'handleSearch', params: { values: '{{ event }}' } },
            ],
          },
          children: [
            {
              id: makeId('search-layout'),
              component: 'Container',
              props: { variant: 'query' },
              children: [
                ...searchFields.map((field) => {
                  const item = formItemFor(field, makeId, { search: true });
                  const control = item.children[0];
                  if (field.type !== 'boolean') {
                    control.props = {
                      ...control.props,
                      style: { width: '100%', ...control.props?.style },
                    };
                  }
                  return item;
                }),
                {
                  id: makeId('filter-actions'),
                  component: 'Form.Item',
                  props: { style: { justifySelf: 'start' } },
                  children: [
                    {
                      id: makeId('filter-actions-space'),
                      component: 'Space',
                      props: { wrap: false, style: { whiteSpace: 'nowrap' } },
                      children: [
                        {
                          id: makeId('btn-search'),
                          component: 'Button',
                          props: { type: 'primary', htmlType: 'submit' },
                          children: '查询',
                        },
                        {
                          id: makeId('btn-reset'),
                          component: 'Button',
                          props: { htmlType: 'button' },
                          events: { onClick: [{ type: 'callMethod', name: 'handleReset' }] },
                          children: '清空',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
  }

  children.push({
    id: 'table-card',
    component: 'Card',
    props: {
      variant: 'borderless',
      styles: {
        body: {
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        },
      },
      style: {
        width: '100%',
        flex: '1 1 0%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        borderRadius: 8,
        border: '1px solid #edf0f5',
      },
    },
    children: [
      {
        id: 'table-toolbar',
        component: 'Flex',
        props: {
          justify: 'space-between',
          align: 'center',
          gap: 12,
          wrap: 'wrap',
          style: { flex: '0 0 auto', marginBottom: 12 },
        },
        children: [
          {
            id: makeId('table-title-wrap'),
            component: 'Space',
            props: { orientation: 'vertical', size: 0 },
            children: [
              {
                id: makeId('table-title'),
                component: 'Typography.Title',
                props: { level: 5, style: { margin: 0 } },
                children: spec.pageName ?? `${spec.entityName}列表`,
              },
              {
                id: makeId('table-summary'),
                component: 'Typography.Text',
                props: { type: 'secondary' },
                children: '{{ "共 " + (state.pagination.totalRows || 0) + " 条" }}',
              },
            ],
          },
          {
            id: 'table-toolbar-actions',
            component: 'Space',
            props: { size: 8 },
            children: toolbarActions,
          },
        ],
      },
      {
        id: 'table-region',
        component: 'Flex',
        props: {
          vertical: true,
          style: {
            width: '100%',
            flex: '1 1 0%',
            minHeight: 0,
            overflow: 'hidden',
          },
        },
        children: [
          {
            id: 'table',
            component: 'Table',
            props: tableProps,
            events: tableEvents,
          },
        ],
      },
    ],
  });

  const dialogs = [];
  if (!routeMode && (operations.has('add') || operations.has('edit')) && spec.formPageId) {
    dialogs.push({
      id: 'record-form',
      component: 'Modal',
      props: {
        title: `{{ dialogPayload?.${spec.primaryKey} ? '编辑${spec.entityName}' : '新增${spec.entityName}' }}`,
        open: false,
        mask: { closable: false },
        keyboard: false,
        closable: true,
        width: spec.formDialogWidth ?? 720,
        okText: '保存',
        cancelText: '取消',
        destroyOnHidden: true,
      },
      events: {
        onOk: [
          {
            type: 'callModuleMethod',
            moduleNodeId: 'model-record-form',
            name: 'submitFromDialog',
          },
          { type: 'callMethod', name: 'query' },
          { type: 'modal', id: 'record-form', open: false },
        ],
      },
      children: [
        {
          id: 'model-record-form',
          component: 'Model',
          props: { fileId: spec.formPageId, params: '{{ dialogPayload || {} }}' },
        },
      ],
    });
  }
  if (!routeMode && operations.has('view') && spec.detailPageId) {
    dialogs.push({
      id: 'record-detail',
      component: 'Drawer',
      props: {
        title: `${spec.entityName}详情`,
        open: false,
        mask: { closable: false },
        keyboard: false,
        closable: true,
        size: spec.detailDrawerWidth ?? 760,
        destroyOnHidden: true,
      },
      children: [
        {
          id: 'model-record-detail',
          component: 'Model',
          props: { fileId: spec.detailPageId, params: '{{ dialogPayload || {} }}' },
        },
      ],
    });
  }

  return {
    id: spec.pageId,
    name: spec.pageName ?? `${spec.entityName}列表`,
    viewport: fixedListViewport(),
    state,
    methods,
    lifecycle: {
      onMount: spec.entry.values
        ? [
            { type: 'setState', key: 'filterValues', value: spec.entry.values },
            { type: 'callMethod', name: 'query', params: { filters: spec.entry.values } },
          ]
        : [{ type: 'callMethod', name: 'query' }],
    },
    body: {
      id: 'root',
      component: 'Container',
      props: {
        direction: 'column',
        gap: 16,
        style: {
          background: '#f5f7fa',
          padding: 24,
          height: '100%',
          minHeight: '100%',
          overflow: 'hidden',
          boxSizing: 'border-box',
        },
      },
      children,
    },
    dialogs,
  };
}

function generateFormPage(spec) {
  const makeId = uniqueIdFactory('node');
  const detailApi = optionalApi(spec, 'detail', 'GET');
  const saveApi = requireApi(spec, 'save', 'POST');
  const formFields = visibleFields(spec.fields, 'form', spec.primaryKey);
  const formId = 'record-form';
  const embedded = spec.embedMode === 'modalEmbedded' || spec.embedMode === 'drawerEmbedded';
  const routeMode = usesRouteNavigation(spec);
  const saveDataExpression = buildSaveDataExpression(spec, formFields);
  const formNode = {
    id: formId,
    component: 'Form',
    props: {
      name: formId,
      layout: 'vertical',
      initialValues: '{{ state.formValues }}',
      disabled: '{{ state.submitting }}',
      scrollToFirstError: true,
    },
    events: {
      onFinish: [{ type: 'callMethod', name: 'handleSubmit', params: { values: '{{ event }}' } }],
    },
    children: formFields.map((field) => formItemFor(field, makeId)),
  };
  if (!embedded) {
    formNode.children.push({
      id: 'form-actions',
      component: 'Flex',
      props: { justify: 'flex-end', align: 'center', gap: 8, style: { paddingTop: 8 } },
      children: [
        {
          id: makeId('btn-submit'),
          component: 'Button',
          props: { type: 'primary', htmlType: 'submit', loading: '{{ state.submitting }}' },
          children: '保存',
        },
        routeMode
          ? {
              id: makeId('btn-back'),
              component: 'Button',
              props: { htmlType: 'button' },
              events: { onClick: [{ type: 'navigate', back: true }] },
              children: '返回',
            }
          : {
              id: makeId('btn-reset'),
              component: 'Button',
              props: { htmlType: 'reset' },
              children: '重置',
            },
      ],
    });
  }

  const children = embedded
    ? [formNode]
    : [
        {
          id: 'form-card',
          component: 'Card',
          props: {
            title: '基本信息',
            variant: 'borderless',
            style: {
              width: '100%',
              maxWidth: 960,
              borderRadius: 8,
              border: '1px solid #edf0f5',
            },
          },
          children: [formNode],
        },
      ];

  const loadBody = [];
  const prefill = spec.entry.values
    ? [{ type: 'setState', key: 'formValues', value: spec.entry.values }]
    : [];
  if (detailApi) {
    loadBody.push({
      type: 'condition',
      if: hasRecordKeyExpression(spec),
      then: [
        { type: 'setState', key: 'loading', value: true },
        gatewayAction(detailApi, {
          params: primaryKeyParamExpression(spec),
          onSuccess: [
            { type: 'setState', key: 'formValues', value: '{{ response || {} }}' },
            ...formFields.map((field) => ({
              type: 'setFormField',
              formRef: formId,
              field: field.name,
              value: `{{ (response || {}).${field.name} }}`,
            })),
            { type: 'setState', key: 'recordId', value: `{{ params.${spec.primaryKey} }}` },
            { type: 'setState', key: 'isEdit', value: true },
          ],
          onFinally: [{ type: 'setState', key: 'loading', value: false }],
        }),
      ],
      ...(prefill.length ? { else: prefill } : {}),
    });
  } else loadBody.push(...prefill);

  return {
    id: spec.pageId,
    name: spec.pageName ?? `${spec.entityName}表单`,
    viewport: contentAutoViewport(),
    state: {
      loading: { type: 'boolean', default: false },
      submitting: { type: 'boolean', default: false },
      isEdit: { type: 'boolean', default: false },
      recordId: { type: spec.entry.schema[spec.primaryKey]?.kind ?? 'string', default: null },
      formValues: { type: 'object', default: {} },
    },
    methods: {
      loadDetail: { params: [], body: loadBody },
      handleSubmit: {
        params: ['values'],
        body: [
          { type: 'setState', key: 'submitting', value: true },
          gatewayAction(saveApi, {
            data: saveDataExpression,
            onSuccess: [
              {
                type: 'message',
                level: 'success',
                content: "{{ state.isEdit ? '更新成功' : '保存成功' }}",
              },
              { type: 'emit', event: 'save', payload: '{{ response || params.values }}' },
              ...(routeMode ? [{ type: 'navigate', back: true }] : []),
            ],
            onError: [
              { type: 'message', level: 'error', content: "{{ '保存失败: ' + error.message }}" },
              { type: 'throw', message: "{{ '保存失败: ' + error.message }}" },
            ],
            onFinally: [{ type: 'setState', key: 'submitting', value: false }],
          }),
        ],
      },
      submitFromDialog: {
        params: [],
        body: [
          {
            type: 'validate',
            formRef: formId,
            onSuccess: [
              { type: 'callMethod', name: 'handleSubmit', params: { values: '{{ values }}' } },
            ],
            onError: [
              { type: 'message', level: 'error', content: '请先修正表单校验错误' },
              { type: 'throw', message: '表单校验失败' },
            ],
          },
        ],
      },
    },
    lifecycle: { onMount: [{ type: 'callMethod', name: 'loadDetail' }] },
    body: {
      id: 'root',
      component: 'Container',
      props: {
        direction: 'column',
        gap: 16,
        style: embedded
          ? { padding: 0, background: '#fff' }
          : {
              background: '#f5f7fa',
              padding: 24,
              minHeight: '100%',
              boxSizing: 'border-box',
            },
      },
      children,
    },
  };
}

function normalizeTimelineSections(spec) {
  const explicit = asArray(spec.timelineSections).map((section, index) => ({
    label: section.label ?? section.title ?? '更新记录',
    dataSource: section.dataSource ?? section.name ?? `records${index + 1}`,
  }));
  if (explicit.length > 0) return explicit;
  return spec.fields
    .filter((field) => TIMELINE_TEXT_PATTERN.test(`${field.name} ${field.label}`))
    .map((field) => ({ label: field.label, dataSource: field.name }));
}

function generateDetailPage(spec) {
  const makeId = uniqueIdFactory('node');
  const detailApi = requireApi(spec, 'detail', 'GET');
  const routeMode = usesRouteNavigation(spec);
  const detailFields = visibleFields(spec.fields, 'detail', spec.primaryKey).filter(
    (field) => !TIMELINE_TEXT_PATTERN.test(`${field.name} ${field.label}`),
  );
  const timelineSections = normalizeTimelineSections(spec);
  const bodyChildren = [
    {
      id: 'detail-card',
      component: 'Card',
      props: {
        title: '基本信息',
        variant: 'borderless',
        style: { width: '100%', borderRadius: 8, border: '1px solid #edf0f5' },
      },
      children: [
        {
          id: 'detail-descriptions',
          component: 'Descriptions',
          props: { column: spec.columns ?? 3, size: 'small', bordered: false },
          children: detailFields.map((field) => ({
            id: makeId(`detail-${field.name}`),
            component: 'Descriptions.Item',
            props: { label: field.label, name: field.name },
            children: `{{ state.detail.${field.reference?.displayPropertyName ?? field.name} || '-' }}`,
          })),
        },
      ],
    },
  ];
  for (const section of timelineSections) {
    bodyChildren.push({
      id: makeId(`${section.dataSource}-card`),
      component: 'Card',
      props: {
        title: section.label,
        variant: 'borderless',
        style: { width: '100%', borderRadius: 8, border: '1px solid #edf0f5' },
      },
      children: [
        {
          id: makeId(`${section.dataSource}-timeline`),
          component: 'Timeline',
          props: {
            items: `{{ (state.detail.${section.dataSource} || []).map(function(item) { return { color: item.color || 'blue', label: item.time || item.createTime || item.createdAt, children: item.content || item.remark || item.title || '-' }; }) }}`,
          },
        },
      ],
    });
  }

  return {
    id: spec.pageId,
    name: spec.pageName ?? `${spec.entityName}详情`,
    viewport: contentAutoViewport(),
    state: {
      loading: { type: 'boolean', default: false },
      detail: { type: 'object', default: {} },
    },
    methods: {
      fetchDetail: {
        params: [],
        body: [
          { type: 'setState', key: 'loading', value: true },
          gatewayAction(detailApi, {
            params: primaryKeyParamExpression(spec),
            onSuccess: [{ type: 'setState', key: 'detail', value: '{{ response || {} }}' }],
            onError: [
              {
                type: 'message',
                level: 'error',
                content: "{{ '加载详情失败: ' + error.message }}",
              },
            ],
            onFinally: [{ type: 'setState', key: 'loading', value: false }],
          }),
        ],
      },
    },
    watchers: [
      {
        watch: `params.${spec.primaryKey}`,
        immediate: true,
        handler: [
          {
            type: 'condition',
            if: hasRecordKeyExpression(spec),
            then: [{ type: 'callMethod', name: 'fetchDetail' }],
          },
        ],
      },
    ],
    body: {
      id: 'root',
      component: 'Container',
      props: {
        direction: 'column',
        gap: 16,
        style: {
          background: '#f5f7fa',
          padding: spec.embedded ? 16 : 24,
          minHeight: '100%',
          boxSizing: 'border-box',
        },
      },
      children: [
        ...(routeMode
          ? [
              {
                id: 'detail-actions',
                component: 'Flex',
                props: { justify: 'flex-start', align: 'center' },
                children: [
                  {
                    id: makeId('btn-back'),
                    component: 'Button',
                    props: { htmlType: 'button' },
                    events: { onClick: [{ type: 'navigate', back: true }] },
                    children: '返回',
                  },
                ],
              },
            ]
          : []),
        {
          id: 'detail-spin',
          component: 'Spin',
          props: { spinning: '{{ state.loading }}' },
          children: bodyChildren,
        },
      ],
    },
  };
}

export function generatePageTemplate(inputSpec) {
  const spec = normalizeSpec(inputSpec);
  spec.entry = prepareEntryParameters(spec);
  const page =
    spec.pageKind === 'list'
      ? generateListPage(spec)
      : spec.pageKind === 'form'
        ? generateFormPage(spec)
        : generateDetailPage(spec);
  if (Object.keys(spec.entry.schema).length) page.paramsSchema = spec.entry.schema;
  if (spec.params) page.params = { ...spec.params };
  for (const [key, state] of Object.entries(spec.entry.optionState)) {
    if (Object.hasOwn(page.state, key))
      throw new Error(`enumFromState conflicts with generated state.${key}`);
    page.state[key] = state;
  }
  const purpose = { list: '查询与管理', form: '新增或编辑', detail: '查看详情' }[spec.pageKind];
  page.description =
    typeof spec.description === 'string' && spec.description.trim()
      ? spec.description.trim()
      : `${spec.entityName}：${purpose}`;
  if (Array.isArray(spec.aliases)) {
    page.aliases = [
      ...new Set(
        spec.aliases
          .filter((item) => typeof item === 'string' && item.trim())
          .map((item) => item.trim()),
      ),
    ];
  }
  if (spec.workspace) {
    const workspace = isObject(spec.workspace) ? spec.workspace : {};
    page.workspace = {
      ...(workspace.title !== undefined ? { title: workspace.title } : {}),
      ...(workspace.dirty !== undefined ? { dirty: workspace.dirty } : {}),
    };
    if (spec.pageKind === 'list')
      page.lifecycle.onRefresh = [{ type: 'callMethod', name: 'query' }];
    if (spec.pageKind === 'form' && workspace.notifyOnSave !== undefined) {
      const save = page.methods.handleSubmit.body.find((action) => action.type === 'callGateway');
      const beforeBack = save.onSuccess.findIndex((action) => action.type === 'navigate');
      save.onSuccess.splice(beforeBack < 0 ? save.onSuccess.length : beforeBack, 0, {
        type: 'refreshTabs',
        target: workspace.notifyOnSave,
      });
    }
  }
  return page;
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      usage();
      return;
    }
    const doc = generatePageTemplate(readSpec(args.spec));
    const json = `${JSON.stringify(doc, null, 2)}\n`;
    if (args.out) {
      fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
      fs.writeFileSync(path.resolve(args.out), json, 'utf8');
    } else {
      process.stdout.write(json);
    }
  } catch (error) {
    console.error(`generate-page-template: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
