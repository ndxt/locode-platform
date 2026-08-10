import type {
  ComponentBindingDiagnostic,
  ComponentBindingRuleContribution,
} from '@shenbi/editor-plugin-api';
import type {
  ComponentContract,
  ContextValueSchema,
  PageSchema,
  SchemaNode,
  StateFieldDef,
} from '@shenbi/schema';
import {
  builtinContracts,
  collectContextSchemaTypeMismatches,
  createAnyContextSchema,
  createArrayContextSchema,
  createObjectContextSchema,
  getExpressionSource,
  inferContextSchemaFromType,
  inferContextValueSchemaFromValue,
  isContextSchemaAssignable,
  isExpressionString,
  mergeContextValueSchema,
  resolveContextSchemaPath,
} from '@shenbi/schema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toSchemaNode(value: unknown): SchemaNode | undefined {
  return isRecord(value) && typeof value.component === 'string' ? (value as SchemaNode) : undefined;
}

const FORM_VALUE_CONTROL_COMPONENTS = new Set([
  'AutoComplete',
  'Cascader',
  'Checkbox',
  'Checkbox.Group',
  'ColorPicker',
  'DatePicker',
  'DatePicker.RangePicker',
  'Input',
  'Input.TextArea',
  'InputNumber',
  'Mentions',
  'Radio',
  'Radio.Group',
  'Rate',
  'Select',
  'Slider',
  'Switch',
  'TimePicker',
  'Transfer',
  'TreeSelect',
  'FileUpload',
  'Upload',
  'Upload.Dragger',
]);

function createPageSchemaRoots(schema: PageSchema): Record<string, ContextValueSchema> {
  const stateProperties: Record<string, ContextValueSchema> = {};
  for (const [key, def] of Object.entries(schema.state ?? {})) {
    const fieldDef = def as StateFieldDef | undefined;
    stateProperties[key] = mergeContextValueSchema(
      fieldDef?.schema,
      inferContextSchemaFromType(fieldDef?.type, fieldDef?.default),
    );
  }

  const paramProperties: Record<string, ContextValueSchema> = {};
  for (const [key, value] of Object.entries(schema.params ?? {})) {
    paramProperties[key] = mergeContextValueSchema(
      schema.paramsSchema?.[key],
      inferContextValueSchemaFromValue(value),
    );
  }
  for (const [key, value] of Object.entries(schema.paramsSchema ?? {})) {
    paramProperties[key] = mergeContextValueSchema(value, paramProperties[key]);
  }

  const computedProperties: Record<string, ContextValueSchema> = Object.fromEntries(
    Object.keys(schema.computed ?? {}).map((key) => [key, createAnyContextSchema('computed')]),
  );
  const datasourceProperties: Record<string, ContextValueSchema> = Object.fromEntries(
    Object.keys(schema.dataSources ?? {}).map((key) => [
      key,
      createObjectContextSchema(
        {
          data: createAnyContextSchema('datasource data'),
          loading: { kind: 'boolean' },
          error: createAnyContextSchema('datasource error'),
        },
        { allowUnknownChildren: true },
      ),
    ]),
  );

  return {
    state: createObjectContextSchema(stateProperties, {
      source: { type: 'component', id: 'state' },
    }),
    params: createObjectContextSchema(paramProperties, {
      source: { type: 'component', id: 'params' },
    }),
    computed: createObjectContextSchema(computedProperties, {
      allowUnknownChildren: true,
      source: { type: 'component', id: 'computed' },
    }),
    ds: createObjectContextSchema(datasourceProperties, {
      allowUnknownChildren: true,
      source: { type: 'component', id: 'ds' },
    }),
  };
}

function unwrapSimplePath(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const source = /^\s*\{\{/.test(value) ? getExpressionSource(value) : value.trim();
  return /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(source) ? source : undefined;
}

function resolveUnknownValueSchema(
  value: unknown,
  roots: Record<string, ContextValueSchema>,
): ContextValueSchema | undefined {
  const simplePath = unwrapSimplePath(value);
  if (simplePath) {
    const resolved = resolveContextSchemaPath(roots, simplePath);
    if (resolved.valid) {
      return resolved.schema;
    }
  }
  if (isExpressionString(value)) {
    return undefined;
  }
  return inferContextValueSchemaFromValue(value);
}

function getDataIndexPath(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const segments = value
      .map((item) => (typeof item === 'string' || typeof item === 'number' ? String(item) : ''))
      .filter(Boolean);
    return segments.length > 0 ? segments.join('.') : undefined;
  }
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function getTableColumns(node: SchemaNode): Record<string, unknown>[] {
  const propColumns = Array.isArray(node.props?.columns) ? node.props.columns : [];
  const nodeColumns = Array.isArray(node.columns) ? node.columns : [];
  return [...propColumns, ...nodeColumns].filter(isRecord);
}

function schemaAtObjectPath(
  schema: ContextValueSchema | undefined,
  path: string,
): ContextValueSchema | undefined {
  if (!schema || !path) {
    return undefined;
  }
  const resolved = resolveContextSchemaPath({ root: schema }, `root.${path}`);
  return resolved.valid ? resolved.schema : undefined;
}

function firstChild(node: SchemaNode): SchemaNode | undefined {
  const children = Array.isArray(node.children) ? node.children : [];
  for (const child of children) {
    const childNode = toSchemaNode(child);
    if (childNode) {
      return childNode;
    }
  }
  return undefined;
}

function expectedValueSchemaForControl(
  component: string | undefined,
): ContextValueSchema | undefined {
  switch (component) {
    case 'InputNumber':
    case 'Slider':
    case 'Rate':
      return { kind: 'number' };
    case 'Switch':
    case 'Checkbox':
      return { kind: 'boolean' };
    case 'Input':
    case 'TextArea':
    case 'Password':
      return { kind: 'string' };
    default:
      return undefined;
  }
}

function hasFormItemName(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  if (typeof value === 'number') {
    return true;
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasFormItemName(item));
  }
  return false;
}

function hasFieldBindingIntent(props: Record<string, unknown> | undefined): boolean {
  if (!props) {
    return false;
  }
  if (props.required === true) {
    return true;
  }
  if (Array.isArray(props.rules) && props.rules.length > 0) {
    return true;
  }
  return ['initialValue', 'valuePropName', 'getValueFromEvent', 'normalize'].some(
    (key) => key in props,
  );
}

function isCollectableFormItem(node: SchemaNode): boolean {
  const props = isRecord(node.props) ? node.props : undefined;
  if (hasFieldBindingIntent(props)) {
    return true;
  }
  const childComponent = firstChild(node)?.component;
  return Boolean(childComponent && FORM_VALUE_CONTROL_COMPONENTS.has(childComponent));
}

export const builtinComponentBindingRules: ComponentBindingRuleContribution[] = [
  {
    id: 'builtin.calendar.templateRenderConflict',
    componentTypes: ['Calendar'],
    check: (context) => {
      const hasCellTemplate =
        Array.isArray(context.node.children) &&
        context.node.children.some((child) => Boolean(toSchemaNode(child)));
      const fullCellRender = context.node.props?.fullCellRender;
      const hasFullCellRender =
        fullCellRender !== undefined &&
        fullCellRender !== null &&
        (typeof fullCellRender !== 'string' || fullCellRender.trim().length > 0);
      if (!hasCellTemplate || !hasFullCellRender) {
        return [];
      }
      return [
        {
          code: 'CALENDAR_TEMPLATE_RENDER_CONFLICT',
          level: 'warning',
          message:
            'Calendar date-cell template overrides fullCellRender in month view; clear one of them to remove the ambiguity',
          nodePath: context.nodePath,
          fieldKey: 'fullCellRender',
        },
      ];
    },
  },
  {
    id: 'builtin.table.dataSourceType',
    componentTypes: ['Table'],
    check: (context) => {
      const dataSourceSchema = context.resolveExpressionSchema(context.node.props?.dataSource);
      if (!dataSourceSchema || dataSourceSchema.kind === 'any') {
        return [];
      }
      const expected = createArrayContextSchema(createAnyContextSchema());
      const mismatches = collectContextSchemaTypeMismatches(
        dataSourceSchema,
        expected,
        'dataSource',
      );
      return mismatches.length > 0
        ? [
            {
              code: 'TABLE_DATASOURCE_TYPE',
              level: 'error',
              message: 'Table dataSource must be an array',
              nodePath: context.nodePath,
              fieldKey: 'dataSource',
              expected,
              actual: dataSourceSchema,
            },
          ]
        : [];
    },
  },
  {
    id: 'builtin.table.columnDataIndex',
    componentTypes: ['Table'],
    check: (context) => {
      const dataSourceSchema = context.resolveExpressionSchema(context.node.props?.dataSource);
      const itemSchema = dataSourceSchema?.kind === 'array' ? dataSourceSchema.items : undefined;
      if (!itemSchema || itemSchema.kind === 'any') {
        return [];
      }
      const diagnostics: ComponentBindingDiagnostic[] = [];
      const columns = getTableColumns(context.node);
      columns.forEach((column, index) => {
        const dataIndex = getDataIndexPath(column.dataIndex);
        if (!dataIndex) {
          return;
        }
        if (!schemaAtObjectPath(itemSchema, dataIndex)) {
          diagnostics.push({
            code: 'TABLE_COLUMN_DATAINDEX_NOT_FOUND',
            level: 'error',
            message: `Table column dataIndex does not exist on row schema: ${dataIndex}`,
            nodePath: context.nodePath,
            fieldKey: `columns[${index}].dataIndex`,
            actual: itemSchema,
          });
        }
      });
      return diagnostics;
    },
  },
  {
    id: 'builtin.form.initialValuesType',
    componentTypes: ['Form'],
    check: (context) => {
      const initialValuesSchema = context.resolveExpressionSchema(
        context.node.props?.initialValues,
      );
      if (!initialValuesSchema || initialValuesSchema.kind === 'any') {
        return [];
      }
      const expected = createObjectContextSchema({}, { allowUnknownChildren: true });
      return isContextSchemaAssignable(initialValuesSchema, expected)
        ? []
        : [
            {
              code: 'FORM_INITIAL_VALUES_TYPE',
              level: 'error',
              message: 'Form initialValues must be an object',
              nodePath: context.nodePath,
              fieldKey: 'initialValues',
              expected,
              actual: initialValuesSchema,
            },
          ];
    },
  },
  {
    id: 'builtin.form.itemName',
    componentTypes: ['Form.Item'],
    check: (context) => {
      if (!isCollectableFormItem(context.node) || hasFormItemName(context.node.props?.name)) {
        return [];
      }
      return [
        {
          code: 'FORM_ITEM_MISSING_NAME',
          level: 'error',
          message:
            'Form.Item wraps a form control but has no name, so Form cannot collect its value',
          nodePath: context.nodePath,
          fieldKey: 'name',
        },
      ];
    },
  },
  {
    id: 'builtin.form.itemField',
    componentTypes: ['Form.Item'],
    check: (context) => {
      const formDataSchema = context.nearestFormDataSchema;
      if (!formDataSchema || formDataSchema.kind === 'any') {
        return [];
      }
      const fieldPath = getDataIndexPath(context.node.props?.name);
      if (!fieldPath) {
        return [];
      }
      const fieldSchema = schemaAtObjectPath(formDataSchema, fieldPath);
      if (!fieldSchema) {
        return [
          {
            code: 'FORM_ITEM_FIELD_NOT_FOUND',
            level: 'error',
            message: `Form.Item name does not exist on form data schema: ${fieldPath}`,
            nodePath: context.nodePath,
            fieldKey: 'name',
            actual: formDataSchema,
          },
        ];
      }
      const expected = expectedValueSchemaForControl(firstChild(context.node)?.component);
      if (!expected || isContextSchemaAssignable(fieldSchema, expected)) {
        return [];
      }
      return [
        {
          code: 'FORM_ITEM_VALUE_TYPE_MISMATCH',
          level: 'error',
          message: `Form.Item value type does not match child control: ${fieldPath}`,
          nodePath: context.nodePath,
          fieldKey: 'name',
          expected,
          actual: fieldSchema,
        },
      ];
    },
  },
];

interface WalkState {
  nearestFormDataSchema?: ContextValueSchema | undefined;
}

function walkNodes(
  input: SchemaNode | SchemaNode[] | undefined,
  basePath: string,
  state: WalkState,
  visitor: (node: SchemaNode, nodePath: string, state: WalkState) => WalkState | undefined,
): void {
  if (!input) {
    return;
  }
  if (Array.isArray(input)) {
    for (let index = 0; index < input.length; index += 1) {
      walkNodes(input[index], `${basePath}[${index}]`, state, visitor);
    }
    return;
  }
  const nextState = visitor(input, basePath, state) ?? state;
  if (Array.isArray(input.children)) {
    for (let index = 0; index < input.children.length; index += 1) {
      const child = toSchemaNode(input.children[index]);
      if (child) {
        walkNodes(child, `${basePath}.children[${index}]`, nextState, visitor);
      }
    }
  }
  for (const [slotName, slotValue] of Object.entries(input.slots ?? {})) {
    walkNodes(
      slotValue as SchemaNode | SchemaNode[] | undefined,
      `${basePath}.slots.${slotName}`,
      nextState,
      visitor,
    );
  }
  for (let index = 0; index < (input.columns ?? []).length; index += 1) {
    const column = input.columns?.[index];
    walkNodes(
      column?.render as SchemaNode | SchemaNode[] | undefined,
      `${basePath}.columns[${index}].render`,
      nextState,
      visitor,
    );
    walkNodes(
      column?.editRender as SchemaNode | SchemaNode[] | undefined,
      `${basePath}.columns[${index}].editRender`,
      nextState,
      visitor,
    );
  }
}

export function collectComponentBindingDiagnostics(
  schema: PageSchema,
  extensionRules: readonly ComponentBindingRuleContribution[] = [],
  componentContracts: readonly ComponentContract[] = builtinContracts,
): ComponentBindingDiagnostic[] {
  const roots = createPageSchemaRoots(schema);
  const componentContractMap = new Map(
    componentContracts.map((contract) => [contract.componentType, contract]),
  );
  const rules =
    componentContracts === builtinContracts
      ? [...builtinComponentBindingRules, ...extensionRules]
      : [...extensionRules];
  const output: ComponentBindingDiagnostic[] = [];
  const visit = (node: SchemaNode, nodePath: string, state: WalkState): WalkState | undefined => {
    const contract = componentContractMap.get(node.component);
    const context = {
      node,
      nodePath,
      page: schema,
      contract,
      nearestFormDataSchema: state.nearestFormDataSchema,
      resolveExpressionSchema: (value: unknown) => resolveUnknownValueSchema(value, roots),
      resolvePathSchema: (path: string) => {
        const resolved = resolveContextSchemaPath(roots, path);
        return resolved.valid ? resolved.schema : undefined;
      },
    };
    for (const rule of rules) {
      if (rule.componentTypes && !rule.componentTypes.includes(node.component)) {
        continue;
      }
      output.push(...rule.check(context));
    }
    if (node.component !== 'Form') {
      return undefined;
    }
    const formDataSchema = resolveUnknownValueSchema(node.props?.initialValues, roots);
    return formDataSchema ? { nearestFormDataSchema: formDataSchema } : undefined;
  };

  walkNodes(schema.body, 'body', {}, visit);
  walkNodes(schema.dialogs, 'dialogs', {}, visit);
  return output;
}
