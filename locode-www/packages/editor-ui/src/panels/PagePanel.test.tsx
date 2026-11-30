import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n/core';
import { LogicOverlay } from '@shenbi/editor-plugin-logic-flow';
import type { PagePanelOpenMethodRequest } from '@shenbi/editor-plugin-api';
import type { ContextValueSchema, PageSchema } from '@shenbi/schema';
import { PagePanel, createPageConsoleLogPatch } from './PagePanel';
import {
  compactTreeToContextSchema,
  contextSchemaToCompactTree,
} from './PageContextSchemaTreeEditor';
import { mergePageContextValueSchemaWithDefaultValue } from './page-context-schema-merge';
import { createMetadataObjectContextSchema } from './page-context-schema-presets';
import { PanelSidecarProvider } from '../ui/PanelSidecar';

beforeAll(() => {
  if (!Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        toJSON: () => ({}),
      }) as DOMRect;
  }
});

beforeEach(() => {
  localStorage.clear();
});

function renderWithSidecar(
  schema: PageSchema,
  onPatchSchema = vi.fn(),
  pluginContext?: unknown,
  openMethodRequest?: PagePanelOpenMethodRequest,
) {
  render(
    <div className="relative" style={{ width: 320, height: 640 }}>
      <PanelSidecarProvider>
        <PagePanel
          schema={schema}
          onPatchSchema={onPatchSchema}
          fileId="page-1"
          pluginContext={pluginContext}
          openMethodRequest={openMethodRequest}
        />
      </PanelSidecarProvider>
    </div>,
  );
  return onPatchSchema;
}

function renderLogicOverlayConsoleLogButtons(schema: PageSchema, onPatchSchema = vi.fn()) {
  render(
    <LogicOverlay
      schema={schema}
      onPatchSchema={vi.fn()}
      selectedId="method:query"
      onClose={vi.fn()}
      debugFileId="page-1"
      isConsoleLogEnabled={() => false}
      onToggleConsoleLog={(actionKey) =>
        onPatchSchema(createPageConsoleLogPatch(schema, 'actions', actionKey))
      }
      isMethodConsoleLogEnabled={() => false}
      onToggleMethodConsoleLog={(methodId) =>
        onPatchSchema(createPageConsoleLogPatch(schema, 'methods', methodId))
      }
    />,
  );
  return onPatchSchema;
}

function addSchemaTreeFieldAt(name: string, schemaId: string) {
  fireEvent.click(screen.getByTestId(`page-schema-add-field-${schemaId}`));
  const input = screen.getByTestId(`page-schema-new-field-${schemaId}`);
  fireEvent.change(input, {
    target: { value: name },
  });
  fireEvent.click(screen.getByTestId(`page-schema-confirm-add-field-${schemaId}`));
}

function openCreateTypePicker() {
  fireEvent.click(screen.getByTestId('page-context-create-type'));
}

function openSchemaTypePicker(schemaId: string) {
  fireEvent.click(screen.getByTestId(`page-schema-type-${schemaId}`));
}

async function applyCreateType(typeValue: string) {
  openCreateTypePicker();
  fireEvent.click(await screen.findByTestId(`page-context-create-type-type-${typeValue}`));
  fireEvent.click(screen.getByTestId('page-context-create-type-apply'));
}

async function applyCreateMetadataType(tableId = 'employee') {
  openCreateTypePicker();
  fireEvent.click(await screen.findByTestId('page-context-create-type-type-metadata-object'));
  await waitFor(() => {
    expect(screen.getByTestId('page-context-create-type-table')).toBeInTheDocument();
  });
  fireEvent.change(screen.getByTestId('page-context-create-type-table'), {
    target: { value: tableId },
  });
  await screen.findByTestId('page-context-create-type-field-id');
  fireEvent.click(screen.getByTestId('page-context-create-type-apply'));
}

async function applySchemaType(schemaId: string, typeValue: string) {
  openSchemaTypePicker(schemaId);
  fireEvent.click(await screen.findByTestId(`page-schema-picker-${schemaId}-type-${typeValue}`));
  fireEvent.click(screen.getByTestId(`page-schema-picker-${schemaId}-apply`));
}

async function applySchemaMetadataType(schemaId: string, tableId = 'employee') {
  openSchemaTypePicker(schemaId);
  fireEvent.click(await screen.findByTestId(`page-schema-picker-${schemaId}-type-metadata-object`));
  await waitFor(() => {
    expect(screen.getByTestId(`page-schema-picker-${schemaId}-table`)).toBeInTheDocument();
  });
  fireEvent.change(screen.getByTestId(`page-schema-picker-${schemaId}-table`), {
    target: { value: tableId },
  });
  await screen.findByTestId(`page-schema-picker-${schemaId}-field-id`);
  fireEvent.click(screen.getByTestId(`page-schema-picker-${schemaId}-apply`));
}

function saveVariableDraft() {
  fireEvent.click(screen.getByTestId('page-context-save-variable'));
}

function createMetadataPluginContext(options?: {
  schema?: ContextValueSchema;
  schemas?: Record<string, ContextValueSchema>;
  tableOptions?: Array<{ value: string; label: string; groupLabel?: string | undefined }>;
  listReject?: boolean;
  schemaReject?: boolean;
}) {
  const metadataSchema =
    options?.schema ??
    ({
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      properties: {
        id: {
          kind: 'number',
          required: true,
          source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
        },
        name: {
          kind: 'string',
          description: '员工姓名',
          source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
        },
      },
    } satisfies ContextValueSchema);
  const execute = vi.fn(async (commandId: string, payload?: unknown) => {
    if (commandId === 'locode.database.listMetadataTableOptions') {
      if (options?.listReject) {
        throw new Error('list failed');
      }
      return {
        options: options?.tableOptions ?? [
          { value: 'employee', label: '员工表', groupLabel: '人事库' },
        ],
      };
    }
    if (commandId === 'locode.database.getMetadataTableSchema') {
      if (options?.schemaReject) {
        throw new Error('schema failed');
      }
      const tableId =
        payload &&
        typeof payload === 'object' &&
        typeof (payload as { tableId?: unknown }).tableId === 'string'
          ? (payload as { tableId: string }).tableId
          : undefined;
      return (tableId ? options?.schemas?.[tableId] : undefined) ?? metadataSchema;
    }
    return undefined;
  });
  return { pluginContext: { commands: { execute } }, execute };
}

describe('PagePanel', () => {
  it('toggles action console log keys and cleans empty debug config', () => {
    expect(createPageConsoleLogPatch({ debug: undefined }, 'actions', 'method:query@0')).toEqual({
      debug: {
        consoleLogs: {
          actions: {
            'method:query@0': true,
          },
        },
      },
    });

    expect(
      createPageConsoleLogPatch(
        {
          debug: {
            consoleLogs: {
              actions: {
                'method:query@0': true,
              },
            },
          },
        },
        'actions',
        'method:query@0',
      ),
    ).toEqual({ debug: undefined });
  });

  it('toggles method console log keys without touching action keys', () => {
    expect(
      createPageConsoleLogPatch(
        {
          debug: {
            consoleLogs: {
              actions: {
                'method:query@0': true,
              },
            },
          },
        },
        'methods',
        'method:query',
      ),
    ).toEqual({
      debug: {
        consoleLogs: {
          actions: {
            'method:query@0': true,
          },
          methods: {
            'method:query': true,
          },
        },
      },
    });
  });

  it('round-trips compact schema trees and preserves same-path metadata', () => {
    const source = { type: 'manual' as const, id: 'filter' };
    const schema = {
      kind: 'object' as const,
      source,
      allowUnknownChildren: true,
      properties: {
        user: {
          kind: 'object' as const,
          required: true,
          nullable: true,
          customType: 'UserFilter',
          source: { type: 'manual' as const, id: 'user' },
          properties: {
            name: {
              kind: 'string' as const,
              enum: ['Alice', 'Bob'],
              source: { type: 'manual' as const, id: 'name' },
            },
          },
        },
        rows: {
          kind: 'array' as const,
          source: { type: 'manual' as const, id: 'rows' },
          items: {
            kind: 'object' as const,
            properties: {
              id: { kind: 'number' as const, required: true },
            },
          },
        },
        enabled: { kind: 'boolean' as const },
      },
    };

    const compact = contextSchemaToCompactTree(schema);
    expect(compact).toEqual({
      user: { name: 'string' },
      rows: [{ id: 'number' }],
      enabled: 'boolean',
    });

    const restored = compactTreeToContextSchema(compact, schema, source);
    expect(restored).toMatchObject({
      kind: 'object',
      allowUnknownChildren: true,
      properties: {
        user: {
          kind: 'object',
          required: true,
          nullable: true,
          customType: 'UserFilter',
          properties: {
            name: {
              kind: 'string',
              enum: ['Alice', 'Bob'],
            },
          },
        },
        rows: {
          kind: 'array',
          items: {
            kind: 'object',
            properties: {
              id: { kind: 'number', required: true },
            },
          },
        },
        enabled: { kind: 'boolean' },
      },
    });
  });

  it('merges default-value schema inference by only filling missing object fields', () => {
    const merged = mergePageContextValueSchemaWithDefaultValue(
      { kind: 'object', properties: {} },
      { sort: 'userName' },
      'filter',
    );

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    expect(merged.properties?.sort).toMatchObject({
      kind: 'string',
      source: { type: 'default-value', id: 'filter' },
    });
  });

  it('keeps schema fields when default-value fields are removed', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'object',
      properties: {
        sort: {
          kind: 'string',
          required: true,
          source: { type: 'manual', id: 'sort' },
        },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(explicitSchema, {}, 'filter');

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    expect(merged.properties?.sort).toMatchObject({
      kind: 'string',
      required: true,
      source: { type: 'manual', id: 'sort' },
    });
  });

  it('keeps manually edited schema types over default-value inference', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'object',
      properties: {
        sort: {
          kind: 'number',
          nullable: true,
          source: { type: 'manual', id: 'sort' },
        },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(
      explicitSchema,
      { sort: 'userName' },
      'filter',
    );

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    expect(merged.properties?.sort).toMatchObject({
      kind: 'number',
      nullable: true,
      source: { type: 'manual', id: 'sort' },
    });
  });

  it('adds new default-value fields to metadata-table schemas without overwriting declared fields', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      properties: {
        id: {
          kind: 'number',
          source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
        },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(
      explicitSchema,
      { id: 1, name: 'Alice' },
      'employee',
    );

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    // Declared metadata field keeps its original type (number, not string)
    expect(merged.properties?.id).toMatchObject({
      kind: 'number',
      source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
    });
    // New field from default value is added with default-value source
    expect(merged.properties?.name).toMatchObject({
      kind: 'string',
      source: { type: 'default-value', id: 'employee' },
    });
  });

  it('protects metadata-table field types from being overwritten by mismatched default values', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      properties: {
        id: {
          kind: 'number',
          required: true,
          source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
        },
        name: {
          kind: 'string',
          source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
        },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(
      explicitSchema,
      { id: 'not-a-number', name: 42, isNew: true },
      'employee',
    );

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    // Declared fields keep their original types despite mismatched defaults
    expect(merged.properties?.id).toMatchObject({ kind: 'number', required: true });
    expect(merged.properties?.name).toMatchObject({ kind: 'string' });
    // Non-declared field is added from default value
    expect(merged.properties?.isNew).toMatchObject({
      kind: 'boolean',
      source: { type: 'default-value', id: 'employee' },
    });
  });

  it('returns cloned metadata-table schema unchanged when default value is not an object', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      properties: {
        id: { kind: 'number' },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(
      explicitSchema,
      'not-an-object',
      'employee',
    );

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    expect(merged.properties?.id).toMatchObject({ kind: 'number' });
    expect(Object.keys(merged.properties ?? {})).toEqual(['id']);
  });

  it('keeps typeRef schemas fixed when merging default values', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      typeRef: {
        kind: 'metadata-table',
        id: 'employee',
        label: '员工',
        fields: ['id'],
      },
      properties: {
        id: { kind: 'number' },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(
      explicitSchema,
      { id: 1, name: 'Alice' },
      'employee',
    );

    expect(merged.kind).toBe('object');
    if (merged.kind !== 'object') throw new Error('Expected object schema');
    expect(merged.typeRef).toEqual(explicitSchema.typeRef);
    expect(Object.keys(merged.properties ?? {})).toEqual(['id']);
  });

  it('does not overwrite existing array item schema from default values', () => {
    const explicitSchema: ContextValueSchema = {
      kind: 'array',
      items: {
        kind: 'object',
        properties: {
          id: { kind: 'number', required: true },
        },
      },
    };

    const merged = mergePageContextValueSchemaWithDefaultValue(
      explicitSchema,
      [{ id: '001', name: 'Alice' }],
      'rows',
    );

    expect(merged.kind).toBe('array');
    if (merged.kind !== 'array') throw new Error('Expected array schema');
    expect(merged.items).toMatchObject({
      kind: 'object',
      properties: {
        id: { kind: 'number', required: true },
      },
    });
    if (merged.items?.kind !== 'object') throw new Error('Expected object item schema');
    expect(merged.items.properties?.name).toBeUndefined();
  });

  it('creates metadata object schemas from selected fields and preserves field metadata', () => {
    const metadataSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      properties: {
        id: {
          kind: 'number',
          required: true,
          description: '员工ID',
          source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
        },
        name: {
          kind: 'string',
          customType: 'dict:EMPLOYEE_NAME',
          source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
        },
      },
    };

    const generated = createMetadataObjectContextSchema(metadataSchema, ['name']);

    expect(generated).toMatchObject({
      kind: 'object',
      source: { type: 'metadata-table', id: 'employee', label: '员工' },
      typeRef: {
        kind: 'metadata-table',
        id: 'employee',
        label: '员工',
        fields: ['name'],
      },
      properties: {
        name: {
          kind: 'string',
          customType: 'dict:EMPLOYEE_NAME',
          source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
        },
      },
    });
    expect(generated.kind).toBe('object');
    if (generated.kind !== 'object') throw new Error('Expected object schema');
    expect(generated.properties?.id).toBeUndefined();
  });

  it('uses camel-case property keys when creating metadata object schemas', () => {
    const metadataSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'users', label: '用户' },
      properties: {
        add_time: {
          kind: 'string',
          source: { type: 'metadata-table', id: 'users.add_time', label: '添加时间' },
        },
        USER_CODE: {
          kind: 'string',
          source: {
            type: 'metadata-table',
            id: 'users.USER_CODE',
            label: '用户编码',
            description: 'property=userCode; column=USER_CODE',
          },
        },
      },
    };

    const generated = createMetadataObjectContextSchema(metadataSchema, ['addTime', 'userCode']);

    expect(generated.kind).toBe('object');
    if (generated.kind !== 'object') throw new Error('Expected object schema');
    expect(generated.properties?.addTime).toMatchObject({
      kind: 'string',
      source: { type: 'metadata-table', id: 'users.add_time', label: '添加时间' },
    });
    expect(generated.properties?.userCode).toMatchObject({
      kind: 'string',
      source: { type: 'metadata-table', id: 'users.USER_CODE', label: '用户编码' },
    });
    expect(generated.properties?.add_time).toBeUndefined();
    expect(generated.properties?.USER_CODE).toBeUndefined();
  });

  it('anchors context detail panel to the sidebar sidecar host instead of the viewport', async () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        aa: 'hello',
      },
    };

    renderWithSidecar(schema);

    fireEvent.click(screen.getByText('aa'));

    const sidecarHost = screen.getByTestId('panel-sidecar-host');
    expect(sidecarHost).toHaveClass('absolute');
    expect(sidecarHost).toHaveClass('left-full');
    expect(sidecarHost).toHaveClass('inset-y-0');
    expect(sidecarHost).toHaveClass('z-[110]');

    const detailPanel = await screen.findByTestId('page-context-detail-panel');
    expect(detailPanel).toHaveClass('h-full');
    expect(detailPanel).not.toHaveClass('fixed');
    expect(screen.queryByText('数据类型')).not.toBeInTheDocument();
    expect(screen.getByTestId('page-context-schema-tree-editor')).toBeInTheDocument();
    expect(screen.getByTestId('page-schema-type-root')).toBeInTheDocument();
  });

  it('keeps the context list as the local scroll container', () => {
    renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      state: Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [
          `state${index}`,
          { type: 'string', default: String(index) },
        ]),
      ),
    });

    const scrollContainer = screen.getByTestId('page-context-list-scroll');
    expect(scrollContainer).toHaveClass('min-h-0');
    expect(scrollContainer).toHaveClass('overflow-y-scroll');
    Array.from(scrollContainer.children).forEach((group) => {
      expect(group).toHaveClass('shrink-0');
    });
  });

  it('shows direct context reference counts and reuses them in delete confirmation', () => {
    renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      params: {
        projectId: 'p1',
        unusedParam: '',
      },
      state: {
        tableData: { type: 'object', default: {} },
        loading: { type: 'boolean', default: false },
        unusedState: { type: 'string', default: '' },
      },
      methods: {
        query: {
          body: [{ type: 'setState', key: 'loading', value: '{{ params.projectId }}' }],
        },
        handleTable: {
          body: [{ type: 'callMethod', name: 'query' }],
        },
        unusedMethod: {
          body: [],
        },
      },
      body: [
        {
          id: 'table-1',
          component: 'Table',
          props: {
            dataSource: '{{ state.tableData.objList }}',
          },
          events: {
            onChange: [{ type: 'callMethod', name: 'handleTable' }],
          },
        },
      ],
    });

    expect(screen.getByTestId('context-ref-count-projectId')).toHaveTextContent('1');
    expect(screen.getByTestId('context-ref-count-unusedParam')).toHaveTextContent('0');
    expect(screen.getByTestId('context-ref-count-tableData')).toHaveTextContent('1');
    expect(screen.getByTestId('context-ref-count-loading')).toHaveTextContent('1');
    expect(screen.getByTestId('context-ref-count-unusedState')).toHaveTextContent('0');
    expect(screen.getByTestId('context-ref-count-query')).toHaveTextContent('1');
    expect(screen.getByTestId('context-ref-count-handleTable')).toHaveTextContent('1');
    expect(screen.getByTestId('context-ref-count-unusedMethod')).toHaveTextContent('0');

    fireEvent.click(screen.getByTestId('delete-tableData'));

    expect(screen.getByText(/当前文件中有 1 处引用/)).toBeInTheDocument();
    expect(screen.getByTestId('confirm-delete-tableData')).toHaveTextContent('删除 (1 引用)');
  });

  it('opens the requested method sidecar from event assist navigation', () => {
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        methods: {
          openDialog: {
            body: [],
          },
        },
      },
      vi.fn(),
      undefined,
      { name: 'openDialog', requestId: 1 },
    );

    expect(screen.getByTestId('page-context-detail-panel')).toBeInTheDocument();
  });

  it('writes method console log config from the method log button', async () => {
    const onPatchSchema = vi.fn();
    renderLogicOverlayConsoleLogButtons(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        methods: {
          query: {
            body: [],
          },
        },
      },
      onPatchSchema,
    );

    fireEvent.click(await screen.findByTitle('开启方法日志'));

    expect(onPatchSchema).toHaveBeenCalledWith({
      debug: {
        consoleLogs: {
          methods: {
            'method:query': true,
          },
        },
      },
    });
  });

  it('writes action console log config from an action card log button', async () => {
    const onPatchSchema = vi.fn();
    renderLogicOverlayConsoleLogButtons(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        methods: {
          query: {
            body: [{ type: 'setState', key: 'listData', value: '{{ response.objList }}' }],
          },
        },
      },
      onPatchSchema,
    );

    fireEvent.click(await screen.findByTitle('开启日志'));

    expect(onPatchSchema).toHaveBeenCalledWith({
      debug: {
        consoleLogs: {
          actions: {
            'method:query@0': true,
          },
        },
      },
    });
  });

  it('renames a declared parameter without adding a default or replacing another declaration', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      paramsSchema: {
        choice: { kind: 'string', enumFromState: 'choices' },
        limit: { kind: 'number' },
      },
    });

    fireEvent.click(screen.getByText('choice'));
    const name = await screen.findByTestId('page-context-variable-name');
    fireEvent.change(name, { target: { value: 'limit' } });
    expect(screen.getByTestId('page-context-save-variable')).toBeDisabled();
    fireEvent.change(name, { target: { value: 'selection' } });
    saveVariableDraft();

    expect(onPatchSchema).toHaveBeenCalledWith({
      params: {},
      paramsSchema: {
        selection: expect.objectContaining({ kind: 'string', enumFromState: 'choices' }),
        limit: { kind: 'number' },
      },
    });
  });

  it('can add a numeric default to a declaration and delete the declaration independently', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: { existing: '' },
      paramsSchema: { limit: { kind: 'number' } },
    });

    fireEvent.click(screen.getByText('limit'));
    const section = await screen.findByTestId('page-context-default-section');
    fireEvent.change(within(section).getByRole('textbox'), { target: { value: '0' } });
    saveVariableDraft();
    expect(onPatchSchema).toHaveBeenCalledWith({
      params: { existing: '', limit: 0 },
      paramsSchema: { limit: expect.objectContaining({ kind: 'number' }) },
    });

    fireEvent.click(screen.getByTestId('delete-limit'));
    fireEvent.click(screen.getByTestId('confirm-delete-limit'));
    expect(onPatchSchema).toHaveBeenLastCalledWith({ params: { existing: '' }, paramsSchema: {} });
  });

  it.each(['', false, 0])('keeps an explicitly declared default of %j on edit', async (value) => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: { entry: value },
    });

    fireEvent.click(screen.getByText('entry'));
    await screen.findByTestId('page-context-save-variable');
    saveVariableDraft();
    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({ params: { entry: value } }),
    );
  });

  it('adds typed params with matching default value and schema', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {},
    });

    fireEvent.click(screen.getAllByTitle('新增')[0]!);
    fireEvent.change(screen.getByPlaceholderText('参数名 (如 projectId)'), {
      target: { value: 'enabled' },
    });
    await applyCreateType('boolean');
    fireEvent.click(screen.getByTestId('confirm-add-param'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { enabled: false },
        paramsSchema: expect.objectContaining({
          enabled: expect.objectContaining({ kind: 'boolean' }),
        }),
      }),
    );
  });

  it('adds typed state with matching default value and schema', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      state: {},
    });

    fireEvent.click(screen.getAllByTitle('新增')[1]!);
    fireEvent.change(screen.getByPlaceholderText('变量名 (如 modalVisible)'), {
      target: { value: 'rows' },
    });
    await applyCreateType('array');
    fireEvent.click(screen.getByTestId('confirm-add-state'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          rows: expect.objectContaining({
            type: 'array',
            default: [],
            schema: expect.objectContaining({ kind: 'array' }),
          }),
        }),
      }),
    );
  });

  it('adds table data component type with expected schema shape', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      state: {},
    });

    fireEvent.click(screen.getAllByTitle('新增')[1]!);
    fireEvent.change(screen.getByPlaceholderText('变量名 (如 modalVisible)'), {
      target: { value: 'tableData' },
    });
    openCreateTypePicker();
    fireEvent.click(
      await screen.findByTestId('page-context-create-type-type-component-table-data'),
    );
    expect(screen.getByText('数据结构')).toBeInTheDocument();
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(screen.getByText('objList')).toBeInTheDocument();
    expect(screen.getByText('selectedKeys')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('page-context-create-type-apply'));
    fireEvent.click(screen.getByTestId('confirm-add-state'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          tableData: expect.objectContaining({
            type: 'object',
            default: {
              loading: false,
              objList: [],
              pageDesc: {
                pageNo: 1,
                pageSize: 10,
                totalRows: 0,
              },
              selectedKeys: [],
            },
            schema: expect.objectContaining({
              kind: 'object',
              customType: 'component-table-data',
              properties: expect.objectContaining({
                loading: expect.objectContaining({
                  kind: 'boolean',
                }),
                objList: expect.objectContaining({
                  kind: 'array',
                  items: expect.objectContaining({ kind: 'object' }),
                }),
                pageDesc: expect.objectContaining({
                  kind: 'object',
                  properties: expect.objectContaining({
                    pageNo: expect.objectContaining({ kind: 'number' }),
                    pageSize: expect.objectContaining({ kind: 'number' }),
                    totalRows: expect.objectContaining({ kind: 'number' }),
                  }),
                }),
                selectedKeys: expect.objectContaining({
                  kind: 'array',
                  items: expect.objectContaining({ kind: 'string' }),
                }),
              }),
            }),
          }),
        }),
      }),
    );
  });

  it('creates params from selected metadata fields', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext, execute } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        params: {},
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getAllByTitle('新增')[0]!);
    fireEvent.change(screen.getByPlaceholderText('参数名 (如 projectId)'), {
      target: { value: 'filter' },
    });
    await applyCreateMetadataType('employee');
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('locode.database.listMetadataTableOptions', undefined);
      expect(screen.getByTestId('confirm-add-param')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('confirm-add-param'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { filter: {} },
        paramsSchema: expect.objectContaining({
          filter: expect.objectContaining({
            kind: 'object',
            properties: expect.objectContaining({
              id: expect.objectContaining({
                kind: 'number',
                required: true,
                source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
              }),
              name: expect.objectContaining({
                kind: 'string',
                description: '员工姓名',
              }),
            }),
          }),
        }),
      }),
    );
  });

  it('creates state objects from selected metadata fields', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        state: {},
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getAllByTitle('新增')[1]!);
    expect(screen.queryByTestId('create-mode-custom')).not.toBeInTheDocument();
    expect(screen.queryByTestId('create-mode-template')).not.toBeInTheDocument();
    expect(screen.getByText('根类型')).toBeInTheDocument();
    expect(screen.queryByText('相关型')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('变量名 (如 modalVisible)'), {
      target: { value: 'employee' },
    });
    await applyCreateMetadataType('employee');
    await waitFor(() => {
      expect(screen.getByTestId('confirm-add-state')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('confirm-add-state'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          employee: expect.objectContaining({
            type: 'object',
            default: {},
            schema: expect.objectContaining({
              kind: 'object',
              properties: expect.objectContaining({
                id: expect.objectContaining({ kind: 'number' }),
                name: expect.objectContaining({ kind: 'string' }),
              }),
            }),
          }),
        }),
      }),
    );
  });

  it('uses semantic root labels before a new variable is named', async () => {
    renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      state: {},
    });

    fireEvent.click(screen.getAllByTitle('新增')[1]!);
    await screen.findByTestId('page-context-detail-panel');
    expect(screen.getByTestId('page-context-schema-tree-editor')).toHaveTextContent('当前值');

    await applyCreateType('object');
    const tree = screen.getByTestId('page-context-schema-tree-editor');
    expect(tree).toHaveTextContent('根对象');
    expect(within(tree).queryByText('[item]')).not.toBeInTheDocument();

    await applyCreateType('array');
    expect(screen.getByTestId('page-context-schema-tree-editor')).toHaveTextContent('根数组');
  });

  it('replaces an existing param data type with a selected metadata object', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        params: { filter: {} },
        paramsSchema: {
          filter: {
            kind: 'object',
            properties: {
              keyword: { kind: 'string' },
            },
          },
        },
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');
    await applySchemaMetadataType('root', 'employee');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.paramsSchema?.filter).toMatchObject({
        kind: 'object',
        typeRef: { kind: 'metadata-table', id: 'employee' },
        properties: expect.objectContaining({
          id: expect.objectContaining({ kind: 'number' }),
          name: expect.objectContaining({ kind: 'string' }),
          keyword: expect.objectContaining({ kind: 'string' }),
        }),
      });
    });
  });

  it('replaces an existing state data type with a selected metadata object', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        state: {
          employee: {
            type: 'object',
            default: {},
            schema: {
              kind: 'object',
              properties: {
                oldField: { kind: 'string' },
              },
            },
          },
        },
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getByText('employee'));
    await screen.findByTestId('page-context-detail-panel');
    await applySchemaMetadataType('root', 'employee');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.state?.employee?.schema).toMatchObject({
        kind: 'object',
        typeRef: { kind: 'metadata-table', id: 'employee' },
        properties: expect.objectContaining({
          id: expect.objectContaining({ kind: 'number' }),
          name: expect.objectContaining({ kind: 'string' }),
          oldField: expect.objectContaining({ kind: 'string' }),
        }),
      });
    });
  });

  it('shows typeRef schemas inline in the tree and keeps来源字段只读', async () => {
    const onPatchSchema = vi.fn();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        state: {
          employee: {
            type: 'object',
            default: {},
            schema: {
              kind: 'object',
              source: { type: 'metadata-table', id: 'employee', label: '员工' },
              typeRef: {
                kind: 'metadata-table',
                id: 'employee',
                label: '员工',
                fields: ['id', 'name'],
              },
              properties: {
                id: {
                  kind: 'number',
                  source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
                },
                name: {
                  kind: 'string',
                  source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
                },
              },
            },
          },
        },
      },
      onPatchSchema,
    );

    fireEvent.click(screen.getByText('employee'));
    await screen.findByTestId('page-context-detail-panel');

    expect(screen.queryByText('数据类型')).not.toBeInTheDocument();
    expect(screen.getByTestId('page-schema-type-root')).toHaveTextContent('全局类型');
    expect(screen.getByTestId('page-schema-type-root')).toHaveTextContent('员工');
    expect(screen.getByTestId('page-context-schema-tree-editor')).toHaveTextContent('id');
    expect(screen.getByTestId('page-context-schema-tree-editor')).toHaveTextContent('name');
    expect(screen.getAllByText(/来源/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('page-schema-delete-id')).not.toBeInTheDocument();
    expect(onPatchSchema).not.toHaveBeenCalled();
  });

  it('keeps root typeRef and saves extension fields separately', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        state: {
          employee: {
            type: 'object',
            default: {},
            schema: {
              kind: 'object',
              source: { type: 'metadata-table', id: 'employee', label: '员工' },
              typeRef: {
                kind: 'metadata-table',
                id: 'employee',
                label: '员工',
                fields: ['id', 'name'],
              },
              properties: {
                id: {
                  kind: 'number',
                  source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
                },
                name: {
                  kind: 'string',
                  source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
                },
              },
            },
          },
        },
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getByText('employee'));
    await screen.findByTestId('page-context-detail-panel');
    addSchemaTreeFieldAt('profile', 'root');
    await applySchemaMetadataType('profile', 'employee');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.state?.employee?.schema).toMatchObject({
        typeRef: { kind: 'metadata-table', id: 'employee' },
        properties: expect.objectContaining({
          id: expect.objectContaining({ kind: 'number' }),
          name: expect.objectContaining({ kind: 'string' }),
          profile: expect.objectContaining({
            kind: 'object',
            typeRef: expect.objectContaining({
              kind: 'metadata-table',
              id: 'employee',
            }),
            properties: expect.objectContaining({
              id: expect.objectContaining({ kind: 'number' }),
            }),
          }),
        }),
      });
    });
  });

  it('uses field-based titles when selecting array item global types in extension fields', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        state: {
          employee: {
            type: 'object',
            default: {},
            schema: {
              kind: 'object',
              source: { type: 'metadata-table', id: 'employee', label: '员工' },
              typeRef: {
                kind: 'metadata-table',
                id: 'employee',
                label: '员工',
                fields: ['id', 'name'],
              },
              properties: {
                id: {
                  kind: 'number',
                  source: { type: 'metadata-table', id: 'employee.id', label: '员工ID' },
                },
                name: {
                  kind: 'string',
                  source: { type: 'metadata-table', id: 'employee.name', label: '姓名' },
                },
              },
            },
          },
        },
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getByText('employee'));
    await screen.findByTestId('page-context-detail-panel');
    addSchemaTreeFieldAt('logs', 'root');
    await applySchemaType('logs', 'array');
    openSchemaTypePicker('logs__item');
    expect(screen.getByText('设置字段「logs」的数组元素类型')).toBeInTheDocument();
    expect(screen.queryByText('logs.item')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('page-schema-picker-logs__item-type-metadata-object'));
    await waitFor(() => {
      expect(screen.getByTestId('page-schema-picker-logs__item-table')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId('page-schema-picker-logs__item-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-schema-picker-logs__item-field-id');
    fireEvent.click(screen.getByTestId('page-schema-picker-logs__item-apply'));
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.state?.employee?.schema?.properties?.logs).toMatchObject({
        kind: 'array',
        items: expect.objectContaining({
          kind: 'object',
          typeRef: expect.objectContaining({
            kind: 'metadata-table',
            id: 'employee',
          }),
        }),
      });
    });
  });

  it('dedupes and sorts recently used global schema types', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext({
      tableOptions: [
        { value: 'employee', label: '员工', groupLabel: '人事库' },
        { value: 'department', label: '部门', groupLabel: '组织库' },
      ],
      schemas: {
        department: {
          kind: 'object',
          source: { type: 'metadata-table', id: 'department', label: '部门' },
          properties: {
            id: {
              kind: 'number',
              source: { type: 'metadata-table', id: 'department.id', label: '部门ID' },
            },
            title: {
              kind: 'string',
              source: { type: 'metadata-table', id: 'department.title', label: '部门名称' },
            },
          },
        },
      },
    });
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        params: { filter: {} },
        paramsSchema: {
          filter: {
            kind: 'object',
            properties: {},
          },
        },
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');
    await applySchemaMetadataType('root', 'employee');
    await applySchemaMetadataType('root', 'department');

    openSchemaTypePicker('root');
    expect(await screen.findByTestId('page-schema-picker-root-recent-0')).toHaveTextContent('部门');
    expect(screen.getByTestId('page-schema-picker-root-recent-1')).toHaveTextContent('员工');
    fireEvent.click(screen.getByTestId('page-schema-picker-root-recent-1'));
    fireEvent.click(screen.getByTestId('page-schema-picker-root-apply'));

    openSchemaTypePicker('root');
    expect(await screen.findByTestId('page-schema-picker-root-recent-0')).toHaveTextContent('员工');
    expect(screen.getByTestId('page-schema-picker-root-recent-1')).toHaveTextContent('部门');
    expect(screen.queryByTestId('page-schema-picker-root-recent-2')).not.toBeInTheDocument();
    expect(onPatchSchema).not.toHaveBeenCalled();
  });

  it('prevents creating duplicate context names', () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      state: {
        rows: { type: 'array', default: [], schema: { kind: 'array', items: { kind: 'any' } } },
      },
    });

    fireEvent.click(screen.getAllByTitle('新增')[1]!);
    fireEvent.change(screen.getByPlaceholderText('变量名 (如 modalVisible)'), {
      target: { value: 'rows' },
    });
    expect(
      screen.getByText(
        i18n.t('contextUi.variables.duplicateName', { ns: 'editorUi' }) +
          i18n.t('contextUi.variables.stateLabel', { ns: 'editorUi' }),
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId('confirm-add-state')).toBeDisabled();
    fireEvent.click(screen.getByTestId('confirm-add-state'));
    expect(onPatchSchema).not.toHaveBeenCalled();
  });

  it('shows metadata load errors and does not submit generated schema', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext({ schemaReject: true });
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        params: {},
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getAllByTitle('新增')[0]!);
    fireEvent.change(screen.getByPlaceholderText('参数名 (如 projectId)'), {
      target: { value: 'filter' },
    });
    openCreateTypePicker();
    fireEvent.click(await screen.findByTestId('page-context-create-type-type-metadata-object'));
    await waitFor(() => {
      expect(screen.getByTestId('page-context-create-type-table')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId('page-context-create-type-table'), {
      target: { value: 'employee' },
    });

    expect(await screen.findByText('元数据字段加载失败')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-add-param')).toBeDisabled();
    fireEvent.click(screen.getByTestId('confirm-add-param'));
    expect(onPatchSchema).not.toHaveBeenCalled();
  });

  it('shows 默认值与结构区，结构默认展开为可编辑树', async () => {
    renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        filter: {},
      },
      paramsSchema: {
        filter: {
          kind: 'object',
          properties: {},
        },
      },
    });

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');

    expect(screen.getByTestId('page-context-default-section')).toHaveTextContent('数据初始值');
    expect(screen.getByTestId('page-context-default-section')).toHaveTextContent('{}');
    const tree = screen.getByTestId('page-context-schema-tree-editor');
    expect(tree).toBeInTheDocument();
    expect(within(tree).getByText('filter')).toBeInTheDocument();
    expect(within(tree).getByText('Object (本地)')).toBeInTheDocument();
    expect(within(tree).queryByText('schema')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-context-data-type-select')).not.toBeInTheDocument();
  });

  it('edits schema fields from the context detail panel with explicit save', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        filter: {},
      },
      paramsSchema: {
        filter: {
          kind: 'object',
          properties: {},
        },
      },
    });

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');
    expect(screen.getByTestId('page-context-schema-tree-editor')).toBeInTheDocument();
    addSchemaTreeFieldAt('keyword', 'root');
    await applySchemaType('keyword', 'string');
    fireEvent.click(screen.getByTestId('page-schema-required-keyword'));
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.paramsSchema?.filter?.properties?.keyword).toMatchObject({
        kind: 'string',
        required: true,
        source: { type: 'manual', id: 'keyword' },
      });
    });
  });

  it('replaces a schema tree field type with a selected metadata object', async () => {
    const onPatchSchema = vi.fn();
    const { pluginContext } = createMetadataPluginContext();
    renderWithSidecar(
      {
        id: 'page-1',
        name: 'Page 1',
        body: [],
        params: {
          filter: {},
        },
        paramsSchema: {
          filter: {
            kind: 'object',
            properties: {
              user: { kind: 'any', source: { type: 'manual', id: 'user' } },
            },
          },
        },
      },
      onPatchSchema,
      pluginContext,
    );

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');
    await applySchemaMetadataType('user', 'employee');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.paramsSchema?.filter?.properties?.user).toMatchObject({
        kind: 'object',
        typeRef: { kind: 'metadata-table', id: 'employee' },
        properties: expect.objectContaining({
          id: expect.objectContaining({ kind: 'number' }),
          name: expect.objectContaining({ kind: 'string' }),
        }),
      });
    });
  });

  it('saves schema tree edits only after draft save', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        filter: {},
      },
      paramsSchema: {
        filter: {
          kind: 'object',
          properties: {
            keyword: { kind: 'any' },
          },
        },
      },
    });

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');
    expect(screen.queryByTestId('page-context-schema-done')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-context-schema-cancel')).not.toBeInTheDocument();
    await applySchemaType('keyword', 'string');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.paramsSchema?.filter?.properties?.keyword).toMatchObject({
        kind: 'string',
      });
    });
  });

  it('discards schema tree edits when the draft is canceled', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        filter: {},
      },
      paramsSchema: {
        filter: {
          kind: 'object',
          properties: {},
        },
      },
    });

    fireEvent.click(screen.getByText('filter'));
    const panel = await screen.findByTestId('page-context-detail-panel');
    addSchemaTreeFieldAt('keyword', 'root');
    await applySchemaType('keyword', 'string');
    fireEvent.click(within(panel).getByText('取消'));

    expect(onPatchSchema).not.toHaveBeenCalled();
    expect(screen.queryByTestId('page-context-detail-panel')).not.toBeInTheDocument();
  });

  it('edits nested object schema fields with tree rows', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        filter: {},
      },
      paramsSchema: {
        filter: {
          kind: 'object',
          properties: {},
        },
      },
    });

    fireEvent.click(screen.getByText('filter'));
    await screen.findByTestId('page-context-detail-panel');
    addSchemaTreeFieldAt('user', 'root');
    await applySchemaType('user', 'object');
    addSchemaTreeFieldAt('name', 'user');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.paramsSchema?.filter?.properties?.user).toMatchObject({
        kind: 'object',
        properties: expect.objectContaining({
          name: expect.objectContaining({ kind: 'any' }),
        }),
      });
    });
  });

  it('edits array item object schema fields', async () => {
    const onPatchSchema = renderWithSidecar({
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        rows: [],
      },
      paramsSchema: {
        rows: {
          kind: 'array',
          items: { kind: 'any' },
        },
      },
    });

    fireEvent.click(screen.getByText('rows'));
    await screen.findByTestId('page-context-detail-panel');
    await applySchemaType('item', 'object');
    addSchemaTreeFieldAt('id', 'item');
    await applySchemaType('item__id', 'number');
    expect(onPatchSchema).not.toHaveBeenCalled();
    saveVariableDraft();

    await waitFor(() => {
      const patch = onPatchSchema.mock.calls.at(-1)?.[0] as Partial<PageSchema>;
      expect(patch.paramsSchema?.rows?.items).toMatchObject({
        kind: 'object',
        properties: expect.objectContaining({
          id: expect.objectContaining({ kind: 'number' }),
        }),
      });
    });
  });
});
