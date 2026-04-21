import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { PagePanel } from './PagePanel';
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

describe('PagePanel', () => {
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
    expect(screen.getByTestId('page-context-schema-section')).toHaveTextContent('object · 0 fields');
    expect(screen.queryByPlaceholderText('字段名')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('page-context-schema-edit'));
    expect(screen.getByPlaceholderText('字段名')).toBeInTheDocument();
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
    expect(screen.queryByPlaceholderText('字段名')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('page-context-schema-edit'));
    fireEvent.change(screen.getByPlaceholderText('字段名'), {
      target: { value: 'keyword' },
    });
    fireEvent.click(screen.getByText('添加'));
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    await waitFor(() => {
      expect(onPatchSchema).toHaveBeenCalledWith(
        expect.objectContaining({
          paramsSchema: expect.objectContaining({
            filter: expect.objectContaining({
              properties: expect.objectContaining({
                keyword: expect.objectContaining({ kind: 'any' }),
              }),
            }),
          }),
        }),
      );
    });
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

    fireEvent.change(screen.getByPlaceholderText('字段名'), {
      target: { value: 'user' },
    });
    fireEvent.change(screen.getAllByRole('combobox').at(-1)!, {
      target: { value: 'object' },
    });
    fireEvent.click(screen.getByText('添加'));

    fireEvent.change(screen.getAllByPlaceholderText('字段名')[0]!, {
      target: { value: 'name' },
    });
    fireEvent.click(screen.getAllByText('添加')[0]!);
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

    fireEvent.change(screen.getAllByRole('combobox').at(-1)!, {
      target: { value: 'object' },
    });
    fireEvent.change(screen.getByPlaceholderText('字段名'), {
      target: { value: 'id' },
    });
    fireEvent.click(screen.getByText('添加'));
    fireEvent.click(screen.getByTestId('page-context-schema-done'));

    await waitFor(() => {
      expect(onPatchSchema).toHaveBeenCalledWith(
        expect.objectContaining({
          paramsSchema: expect.objectContaining({
            rows: expect.objectContaining({
              items: expect.objectContaining({
                kind: 'object',
                properties: expect.objectContaining({
                  id: expect.objectContaining({ kind: 'any' }),
                }),
              }),
            }),
          }),
        }),
      );
    });
  });
});
