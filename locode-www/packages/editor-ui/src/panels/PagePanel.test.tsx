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

function renderWithSidecar(schema: PageSchema, onPatchSchema = vi.fn()) {
  render(
    <div className="relative" style={{ width: 320, height: 640 }}>
      <PanelSidecarProvider>
        <PagePanel schema={schema} onPatchSchema={onPatchSchema} fileId="page-1" />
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
    expect(screen.getByText('Data Type')).toBeInTheDocument();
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
    fireEvent.change(screen.getByTestId('new-param-type'), {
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
    fireEvent.change(screen.getByTestId('new-state-type'), {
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

  it('shows default value expanded and schema collapsed in readonly mode', async () => {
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

    expect(screen.getByTestId('page-context-default-section')).toHaveTextContent('Default Value');
    expect(screen.getByTestId('page-context-default-section')).toHaveTextContent('{}');
    expect(screen.getByTestId('page-context-schema-section')).toHaveTextContent(
      'object · 0 fields',
    );

    fireEvent.click(screen.getByText('Schema'));
    const tree = screen.getByTestId('page-context-schema-tree-editor');
    expect(tree).toBeInTheDocument();
    expect(within(tree).queryByText('schema')).not.toBeInTheDocument();
    expect(screen.queryByText('Object Fields')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('page-context-schema-edit'));
    expect(screen.getByTestId('page-context-schema-tree-editor')).toBeInTheDocument();
    expect(screen.queryByText('Object Fields')).not.toBeInTheDocument();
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
    expect(screen.getByText('Schema')).toBeInTheDocument();
    expect(screen.queryByText('Object Fields')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('page-context-schema-edit'));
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
    fireEvent.click(screen.getByTestId('page-context-schema-edit'));

    fireEvent.change(screen.getByTestId('page-schema-type-keyword'), {
      target: { value: 'string' },
    });
    expect(onPatchSchema).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('page-context-schema-cancel'));
    fireEvent.click(screen.getByTestId('page-context-schema-edit'));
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
    fireEvent.click(screen.getByTestId('page-context-schema-edit'));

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
