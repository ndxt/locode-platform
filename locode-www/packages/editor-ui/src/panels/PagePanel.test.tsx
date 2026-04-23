import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ContextValueSchema, PageSchema } from '@shenbi/schema';
import { PagePanel } from './PagePanel';
import {
  compactTreeToContextSchema,
  contextSchemaToCompactTree,
  validateCompactSchemaTree,
} from './PageContextSchemaTreeEditor';
import { mergePageContextValueSchemaWithDefaultValue } from './page-context-schema-merge';
import {
  createMetadataObjectContextSchema,
  createTableStateContextPreset,
} from './page-context-schema-presets';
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

function renderWithSidecar(schema: PageSchema, onPatchSchema = vi.fn(), pluginContext?: any) {
  render(
    <div className="relative" style={{ width: 320, height: 640 }}>
      <PanelSidecarProvider>
        <PagePanel
          schema={schema}
          onPatchSchema={onPatchSchema}
          fileId="page-1"
          pluginContext={pluginContext}
        />
      </PanelSidecarProvider>
    </div>,
  );
  return onPatchSchema;
}

function addSchemaTreeField(name: string, addButtonIndex = 0) {
  fireEvent.click(screen.getAllByTitle('添加字段')[addButtonIndex]!);
  const input = screen.getByDisplayValue('字段名');
  fireEvent.change(input, {
    target: { value: name },
  });
  fireEvent.keyDown(input, { key: 'Enter' });
}

function createMetadataPluginContext(options?: {
  schema?: ContextValueSchema;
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
  const execute = vi.fn(async (commandId: string) => {
    if (commandId === 'locode.database.listMetadataTableOptions') {
      if (options?.listReject) {
        throw new Error('list failed');
      }
      return {
        options: [{ value: 'employee', label: '员工表', groupLabel: '人事库' }],
      };
    }
    if (commandId === 'locode.database.getMetadataTableSchema') {
      if (options?.schemaReject) {
        throw new Error('schema failed');
      }
      return metadataSchema;
    }
    return undefined;
  });
  return { pluginContext: { commands: { execute } }, execute };
}

describe('PagePanel', () => {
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

  it('rejects compact tree shapes that would break schema semantics', () => {
    expect(validateCompactSchemaTree({ 'bad-name': 'string' })).toMatchObject({ valid: false });
    expect(validateCompactSchemaTree(['string', 'number'])).toMatchObject({ valid: false });
    expect(validateCompactSchemaTree({ ok: 'plain text' })).toMatchObject({ valid: false });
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

  it('creates table state presets with selected metadata row schema', () => {
    const rowSchema: ContextValueSchema = {
      kind: 'object',
      properties: {
        id: { kind: 'number', required: true },
      },
    };

    const preset = createTableStateContextPreset(rowSchema);

    expect(preset.defaultValue).toEqual({
      loading: false,
      pagination: { current: 1, pageSize: 10, total: 0 },
      selectedRowKeys: [],
      selectedRows: [],
      sorter: {},
      tableData: [],
    });
    expect(preset.schema).toMatchObject({
      kind: 'object',
      properties: {
        loading: { kind: 'boolean' },
        pagination: {
          kind: 'object',
          properties: {
            current: { kind: 'number' },
            pageSize: { kind: 'number' },
            total: { kind: 'number' },
          },
        },
        selectedRowKeys: { kind: 'array', items: { kind: 'any' } },
        selectedRows: {
          kind: 'array',
          items: { kind: 'object', properties: { id: { kind: 'number', required: true } } },
        },
        sorter: { kind: 'object', allowUnknownChildren: true },
        tableData: {
          kind: 'array',
          items: { kind: 'object', properties: { id: { kind: 'number', required: true } } },
        },
      },
    });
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
    expect(screen.getByText('数据类型')).toBeInTheDocument();
    expect(screen.getByTestId('page-context-data-type-select')).toHaveClass('text-[11px]');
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

  it('adds typed params with matching default value and schema', () => {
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
    fireEvent.change(screen.getByTestId('page-context-create-type'), {
      target: { value: 'boolean' },
    });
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

  it('adds typed state with matching default value and schema', () => {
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
    fireEvent.change(screen.getByTestId('page-context-create-type'), {
      target: { value: 'array' },
    });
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
    fireEvent.change(screen.getByTestId('page-context-create-type'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('locode.database.listMetadataTableOptions', undefined);
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-context-create-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-context-create-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-context-create-metadata-field-id');
    await waitFor(() => {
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
    fireEvent.change(screen.getByPlaceholderText('变量名 (如 modalVisible)'), {
      target: { value: 'employee' },
    });
    fireEvent.change(screen.getByTestId('page-context-create-type'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-context-create-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-context-create-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-context-create-metadata-field-name');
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

  it('creates table state templates via template mode with selectable fields', async () => {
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
    fireEvent.change(screen.getByPlaceholderText('变量名 (如 modalVisible)'), {
      target: { value: 'employeeTable' },
    });

    // Switch to template mode
    fireEvent.click(screen.getByTestId('create-mode-template'));

    // Select the table-state template
    fireEvent.click(screen.getByTestId('page-context-create-preset-table-state'));

    // All table state template fields should be checked by default
    const loadingField = screen.getByTestId(
      'page-context-create-preset-field-loading',
    ) as HTMLInputElement;
    const paginationField = screen.getByTestId(
      'page-context-create-preset-field-pagination',
    ) as HTMLInputElement;
    const selectedRowKeysField = screen.getByTestId(
      'page-context-create-preset-field-selectedRowKeys',
    ) as HTMLInputElement;
    const tableDataField = screen.getByTestId(
      'page-context-create-preset-field-tableData',
    ) as HTMLInputElement;
    const sorterField = screen.getByTestId(
      'page-context-create-preset-field-sorter',
    ) as HTMLInputElement;
    const selectedRowsField = screen.getByTestId(
      'page-context-create-preset-field-selectedRows',
    ) as HTMLInputElement;

    expect(loadingField.checked).toBe(true);
    expect(paginationField.checked).toBe(true);
    expect(selectedRowKeysField.checked).toBe(true);
    expect(tableDataField.checked).toBe(true);
    expect(sorterField.checked).toBe(true);
    expect(selectedRowsField.checked).toBe(true);

    // Submit with default fields (no metadata import needed for basic usage)
    fireEvent.click(screen.getByTestId('confirm-add-state'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          employeeTable: expect.objectContaining({
            type: 'object',
            default: expect.objectContaining({
              loading: false,
              pagination: { pageNo: 1, pageSize: 10, totalRows: 0 },
              selectedRowKeys: [],
              selectedRows: [],
              sorter: {},
              tableData: [],
            }),
            schema: expect.objectContaining({
              kind: 'object',
              properties: expect.objectContaining({
                loading: expect.objectContaining({ kind: 'boolean' }),
                pagination: expect.objectContaining({
                  kind: 'object',
                  properties: expect.objectContaining({
                    pageNo: expect.objectContaining({ kind: 'number' }),
                    pageSize: expect.objectContaining({ kind: 'number' }),
                    totalRows: expect.objectContaining({ kind: 'number' }),
                  }),
                }),
                selectedRowKeys: expect.objectContaining({ kind: 'array' }),
                selectedRows: expect.objectContaining({ kind: 'array' }),
                sorter: expect.objectContaining({ kind: 'object' }),
                tableData: expect.objectContaining({ kind: 'array' }),
              }),
            }),
          }),
        }),
      }),
    );
    const patch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(patch.state?.employeeTable?.schema?.properties?.sorter).toBeDefined();
    expect(patch.state?.employeeTable?.schema?.properties?.selectedRows).toBeDefined();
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
    fireEvent.change(screen.getByTestId('page-context-data-type-select'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-context-editor-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-context-editor-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-context-editor-metadata-field-id');
    await waitFor(() => {
      expect(screen.getByTestId('page-context-editor-metadata-apply')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('page-context-editor-metadata-apply'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { filter: {} },
        paramsSchema: expect.objectContaining({
          filter: expect.objectContaining({
            kind: 'object',
            source: { type: 'metadata-table', id: 'employee', label: '员工' },
            properties: expect.objectContaining({
              id: expect.objectContaining({ kind: 'number' }),
              name: expect.objectContaining({ kind: 'string' }),
            }),
          }),
        }),
      }),
    );
    const patch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(patch.paramsSchema?.filter?.properties?.keyword).toBeUndefined();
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
    fireEvent.change(screen.getByTestId('page-context-data-type-select'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-context-editor-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-context-editor-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-context-editor-metadata-field-name');
    await waitFor(() => {
      expect(screen.getByTestId('page-context-editor-metadata-apply')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('page-context-editor-metadata-apply'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          employee: expect.objectContaining({
            type: 'object',
            default: {},
            schema: expect.objectContaining({
              kind: 'object',
              source: { type: 'metadata-table', id: 'employee', label: '员工' },
              properties: expect.objectContaining({
                id: expect.objectContaining({ kind: 'number' }),
                name: expect.objectContaining({ kind: 'string' }),
              }),
            }),
          }),
        }),
      }),
    );
    const patch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(patch.state?.employee?.schema?.properties?.oldField).toBeUndefined();
  });

  it('shows typeRef schemas as fixed global previews and keeps fields collapsed by default', async () => {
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

    expect(screen.getByTestId('page-context-data-type-select')).toHaveValue('metadata-object');
    expect(screen.getByTestId('schema-source-badge')).toHaveTextContent('全局类型');
    expect(screen.getByTestId('page-context-schema-section')).toHaveTextContent('全局类型');
    expect(screen.queryByTestId('page-context-schema-edit')).not.toBeInTheDocument();
    expect(screen.getByTestId('page-context-schema-edit-extension')).toBeInTheDocument();

    fireEvent.click(screen.getByText('结构'));
    expect(screen.getByTestId('page-context-schema-type-ref-preview')).toBeInTheDocument();
    expect(screen.queryByTestId('page-context-schema-type-ref-fields')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('page-context-schema-type-ref-toggle-fields'));
    expect(screen.getByTestId('page-context-schema-type-ref-fields')).toHaveTextContent('id');
    expect(screen.getByTestId('page-context-schema-type-ref-fields')).toHaveTextContent('name');
    expect(screen.queryByTestId('page-context-schema-done')).not.toBeInTheDocument();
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
    fireEvent.click(screen.getByText('结构'));
    fireEvent.click(screen.getByTestId('page-context-schema-edit-extension'));
    fireEvent.change(screen.getByPlaceholderText('字段名'), {
      target: { value: 'profile' },
    });
    fireEvent.click(screen.getByTitle('添加字段'));
    await screen.findByTestId('page-schema-change-type-profile');
    fireEvent.click(screen.getByTestId('page-schema-change-type-profile'));
    fireEvent.change(screen.getByTestId('page-schema-metadata-type'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-schema-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-schema-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-schema-metadata-field-id');
    await waitFor(() => {
      expect(screen.getByTestId('page-schema-metadata-apply')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('page-schema-metadata-apply'));
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          employee: expect.objectContaining({
            schema: expect.objectContaining({
              typeRef: expect.objectContaining({
                kind: 'metadata-table',
                id: 'employee',
              }),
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
            }),
          }),
        }),
      }),
    );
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
    fireEvent.click(screen.getByText('结构'));
    fireEvent.click(screen.getByTestId('page-context-schema-edit-extension'));
    fireEvent.change(screen.getByPlaceholderText('字段名'), {
      target: { value: 'logs' },
    });
    fireEvent.click(screen.getByTitle('添加字段'));
    await screen.findByTestId('page-schema-change-type-logs');
    fireEvent.click(screen.getByTestId('page-schema-change-type-logs'));
    fireEvent.change(screen.getByTestId('page-schema-metadata-type'), {
      target: { value: 'array' },
    });
    fireEvent.click(screen.getByTestId('page-schema-metadata-apply'));

    fireEvent.click(screen.getByTestId('page-schema-open-structure-logs'));
    await screen.findByTestId('page-schema-change-type-logs__0');
    fireEvent.click(screen.getByTestId('page-schema-change-type-logs__0'));

    expect(screen.getByText('设置字段「logs」的数组元素类型')).toBeInTheDocument();
    expect(screen.queryByText('logs.item')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('page-schema-metadata-type'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-schema-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-schema-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-schema-metadata-field-id');
    fireEvent.click(screen.getByTestId('page-schema-metadata-apply'));
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        state: expect.objectContaining({
          employee: expect.objectContaining({
            schema: expect.objectContaining({
              typeRef: expect.objectContaining({
                kind: 'metadata-table',
                id: 'employee',
              }),
              properties: expect.objectContaining({
                logs: expect.objectContaining({
                  kind: 'array',
                  items: expect.objectContaining({
                    kind: 'object',
                    typeRef: expect.objectContaining({
                      kind: 'metadata-table',
                      id: 'employee',
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    );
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
    expect(screen.getByText('已存在同名 State')).toBeInTheDocument();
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
    fireEvent.change(screen.getByTestId('page-context-create-type'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-context-create-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-context-create-metadata-table'), {
      target: { value: 'employee' },
    });

    expect(await screen.findByText('元数据字段加载失败')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-add-param')).toBeDisabled();
    fireEvent.click(screen.getByTestId('confirm-add-param'));
    expect(onPatchSchema).not.toHaveBeenCalled();
  });

  it('shows default value expanded and schema collapsed, auto-enters edit when expanded', async () => {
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

    expect(screen.getByTestId('page-context-default-section')).toHaveTextContent('默认值');
    expect(screen.getByTestId('page-context-default-section')).toHaveTextContent('{}');
    expect(screen.getByTestId('page-context-schema-section')).toHaveTextContent(
      'object · 0 fields',
    );

    // Clicking Schema now auto-enters edit mode
    fireEvent.click(screen.getByText('结构'));
    const tree = screen.getByTestId('page-context-schema-tree-editor');
    expect(tree).toBeInTheDocument();
    expect(within(tree).queryByText('schema')).not.toBeInTheDocument();
    expect(screen.queryByText('Object Fields')).not.toBeInTheDocument();
    // Edit mode is auto-entered, so done/cancel buttons should be visible
    expect(screen.getByTestId('page-context-schema-done')).toBeInTheDocument();
    expect(screen.getByTestId('page-context-schema-cancel')).toBeInTheDocument();
  });

  it('edits schema fields from the context detail panel after explicit edit', async () => {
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
    expect(screen.getByText('结构')).toBeInTheDocument();
    expect(screen.queryByText('Object Fields')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('结构'));
    expect(screen.getByTestId('page-context-schema-tree-editor')).toBeInTheDocument();
    addSchemaTreeField('keyword');
    await screen.findByTestId('page-schema-type-keyword');
    fireEvent.change(screen.getByTestId('page-schema-type-keyword'), {
      target: { value: 'string' },
    });
    fireEvent.click(screen.getByTestId('page-schema-required-keyword'));
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        paramsSchema: expect.objectContaining({
          filter: expect.objectContaining({
            properties: expect.objectContaining({
              keyword: expect.objectContaining({
                kind: 'string',
                required: true,
                source: { type: 'manual', id: 'keyword' },
              }),
            }),
          }),
        }),
      }),
    );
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
    fireEvent.click(screen.getByText('结构'));
    fireEvent.change(screen.getByTestId('page-schema-type-user'), {
      target: { value: 'metadata-object' },
    });
    await waitFor(() => {
      const select = screen.getByTestId('page-schema-metadata-table') as HTMLSelectElement;
      expect(select.options.length).toBeGreaterThan(1);
    });
    fireEvent.change(screen.getByTestId('page-schema-metadata-table'), {
      target: { value: 'employee' },
    });
    await screen.findByTestId('page-schema-metadata-field-id');
    await waitFor(() => {
      expect(screen.getByTestId('page-schema-metadata-apply')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('page-schema-metadata-apply'));
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    expect(onPatchSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        paramsSchema: expect.objectContaining({
          filter: expect.objectContaining({
            properties: expect.objectContaining({
              user: expect.objectContaining({
                kind: 'object',
                source: { type: 'metadata-table', id: 'employee', label: '员工' },
                properties: expect.objectContaining({
                  id: expect.objectContaining({ kind: 'number' }),
                  name: expect.objectContaining({ kind: 'string' }),
                }),
              }),
            }),
          }),
        }),
      }),
    );
  });

  it('keeps schema tree edits as draft until done and discards cancel', async () => {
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
    fireEvent.click(screen.getByText('结构'));

    fireEvent.change(screen.getByTestId('page-schema-type-keyword'), {
      target: { value: 'string' },
    });
    expect(onPatchSchema).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('page-context-schema-cancel'));
    // Schema section is still open but in readonly mode. Close then reopen to auto-edit.
    fireEvent.click(screen.getByText('结构')); // close
    fireEvent.click(screen.getByText('结构')); // reopen with auto-edit
    expect(screen.getByTestId('page-schema-type-keyword')).toHaveValue('any');
    expect(onPatchSchema).not.toHaveBeenCalled();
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
    fireEvent.click(screen.getByText('结构'));

    addSchemaTreeField('user');
    await screen.findByTestId('page-schema-type-user');
    fireEvent.change(screen.getByTestId('page-schema-type-user'), {
      target: { value: 'object' },
    });
    await waitFor(() => {
      expect(screen.getAllByTitle('添加字段').length).toBeGreaterThan(1);
    });
    addSchemaTreeField('name', 1);
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    await waitFor(() => {
      expect(onPatchSchema).toHaveBeenCalledWith(
        expect.objectContaining({
          paramsSchema: expect.objectContaining({
            filter: expect.objectContaining({
              properties: expect.objectContaining({
                user: expect.objectContaining({
                  kind: 'object',
                  properties: expect.objectContaining({
                    name: expect.objectContaining({ kind: 'any' }),
                  }),
                }),
              }),
            }),
          }),
        }),
      );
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
    fireEvent.click(screen.getByTestId('page-context-schema-edit'));

    fireEvent.change(screen.getByTestId('page-schema-array-item-type'), {
      target: { value: 'object' },
    });
    expect(screen.queryByTestId('page-schema-type-0')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('字段名'), {
      target: { value: 'id' },
    });
    fireEvent.click(screen.getByTestId('page-schema-array-item-add-field'));
    await screen.findByTestId('page-schema-type-0__id');
    fireEvent.change(screen.getByTestId('page-schema-type-0__id'), {
      target: { value: 'number' },
    });
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    await waitFor(() => {
      expect(onPatchSchema).toHaveBeenCalledWith(
        expect.objectContaining({
          paramsSchema: expect.objectContaining({
            rows: expect.objectContaining({
              items: expect.objectContaining({
                kind: 'object',
                properties: expect.objectContaining({
                  id: expect.objectContaining({ kind: 'number' }),
                }),
              }),
            }),
          }),
        }),
      );
    });
  });
});
