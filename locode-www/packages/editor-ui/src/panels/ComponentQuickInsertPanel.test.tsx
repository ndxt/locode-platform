import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentContract, ContextValueSchema, PageSchema } from '@shenbi/schema';
import { i18n } from '@shenbi/i18n';
import { ComponentQuickInsertPanel } from './ComponentQuickInsertPanel';
import { COMPONENT_USAGE_STORAGE_KEY } from './component-usage';

function createContract(componentType: string, category = 'general'): ComponentContract {
  return {
    componentType,
    category,
    icon:
      componentType === 'Table'
        ? 'Table'
        : componentType === 'Form'
          ? 'ClipboardList'
          : componentType === 'Model'
            ? 'LayoutTemplate'
            : 'MousePointer2',
  } as ComponentContract;
}

function createPageSchema(): PageSchema {
  return {
    id: 'page',
    name: 'Page',
    body: [],
  };
}

function createMetadataSchema(): ContextValueSchema {
  return {
    kind: 'object',
    properties: {
      id: {
        kind: 'string',
        required: true,
        source: { type: 'metadata-table', id: 'users.id', label: 'ID' },
      },
      userName: {
        kind: 'string',
        source: { type: 'metadata-table', id: 'users.userName', label: 'User Name' },
      },
    },
  };
}

function selectQuickInsertOption(container: HTMLElement, testId: string, optionName: string) {
  fireEvent.click(within(container).getByTestId(testId));
  fireEvent.click(within(container).getByRole('option', { name: optionName }));
}

describe('ComponentQuickInsertPanel', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
    localStorage.removeItem(COMPONENT_USAGE_STORAGE_KEY);
  });

  afterEach(async () => {
    await i18n.changeLanguage('zh-CN');
  });

  it('keeps normal components as direct insert', () => {
    const onInsert = vi.fn();
    const onClose = vi.fn();

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Button')]}
        onInsert={onInsert}
        onClose={onClose}
      />,
    );

    expect(screen.getByLabelText('Smart setup')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Button'));

    expect(onInsert).toHaveBeenCalledWith('Button');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders frequent components first and marks smart setup on icons', () => {
    localStorage.setItem(
      COMPONENT_USAGE_STORAGE_KEY,
      JSON.stringify({
        Input: { count: 5, lastUsedAt: 1000 },
        Table: { count: 2, lastUsedAt: 2000 },
      }),
    );

    render(
      <ComponentQuickInsertPanel
        contracts={[
          createContract('Button'),
          createContract('Input'),
          createContract('Table', 'data-display'),
        ]}
        pageSchema={createPageSchema()}
        onInsertPreset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const frequentHeading = screen.getByRole('heading', { name: 'Frequent' });
    const frequentGroup = frequentHeading.closest('div');
    expect(frequentGroup).not.toBeNull();
    expect(within(frequentGroup as HTMLElement).getByText('Input')).toBeInTheDocument();
    expect(within(frequentGroup as HTMLElement).getByText('Table')).toBeInTheDocument();
    expect(screen.queryByText('Table supports smart setup')).not.toBeInTheDocument();
    expect(screen.getAllByLabelText('Smart setup').length).toBeGreaterThan(0);
  });

  it('uses Alt number shortcuts for frequent components', () => {
    const onInsert = vi.fn();
    localStorage.setItem(
      COMPONENT_USAGE_STORAGE_KEY,
      JSON.stringify({
        Input: { count: 5, lastUsedAt: 1000 },
        Button: { count: 3, lastUsedAt: 2000 },
      }),
    );

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Button'), createContract('Input')]}
        onInsert={onInsert}
        onClose={vi.fn()}
      />,
    );

    fireEvent.keyDown(document, { key: 'Alt' });
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: '!', code: 'Digit2', altKey: true });

    expect(onInsert).toHaveBeenCalledWith('Button');
  });

  it('shows Alt shortcut labels when modifier state is observed on other events', () => {
    localStorage.setItem(
      COMPONENT_USAGE_STORAGE_KEY,
      JSON.stringify({
        Input: { count: 5, lastUsedAt: 1000 },
        Button: { count: 3, lastUsedAt: 2000 },
      }),
    );

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Button'), createContract('Input')]}
        onInsert={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.keyDown(document, { key: 'Shift', altKey: true });
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    fireEvent.keyUp(document, { key: 'Alt', code: 'AltLeft', altKey: true });
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('Alt number opens smart setup for frequent components with presets', async () => {
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listMetadataTableOptions') {
        return { options: [{ value: 'users', label: 'Users' }] };
      }
      return createMetadataSchema();
    });
    localStorage.setItem(
      COMPONENT_USAGE_STORAGE_KEY,
      JSON.stringify({
        Table: { count: 5, lastUsedAt: 1000 },
      }),
    );

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Table', 'data-display'), createContract('Button')]}
        pageSchema={createPageSchema()}
        pluginContext={{ commands: { execute } }}
        onInsertPreset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.keyDown(document, { key: 'Alt' });
    fireEvent.keyDown(document, { key: '1', altKey: true });

    expect(await screen.findByTestId('table-quick-insert-config')).toBeInTheDocument();
  });

  it('opens table config step and applies selected metadata fields', async () => {
    const onInsert = vi.fn();
    const onInsertPreset = vi.fn();
    const onClose = vi.fn();
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listMetadataTableOptions') {
        return { options: [{ value: 'users', label: 'Users' }] };
      }
      if (commandId === 'locode.database.getMetadataTableSchema') {
        return createMetadataSchema();
      }
      return undefined;
    });

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Table', 'data-display'), createContract('Button')]}
        pageSchema={createPageSchema()}
        pluginContext={{ commands: { execute } }}
        onInsert={onInsert}
        onInsertPreset={onInsertPreset}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByText('Table'));

    const panel = await screen.findByTestId('table-quick-insert-config');
    expect(within(panel).getByText('Configure Table')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(panel).getByTestId('table-quick-insert-metadata')).not.toBeDisabled(),
    );

    selectQuickInsertOption(panel, 'table-quick-insert-metadata', 'Users');

    const idField = await within(panel).findByTestId('table-quick-insert-field-id');
    const nameField = await within(panel).findByTestId('table-quick-insert-field-userName');
    expect((idField as HTMLInputElement).checked).toBe(true);
    expect((nameField as HTMLInputElement).checked).toBe(true);

    fireEvent.click(nameField);
    selectQuickInsertOption(panel, 'table-quick-insert-row-key', 'id');
    fireEvent.click(within(panel).getByTestId('table-quick-insert-apply'));

    expect(onInsert).not.toHaveBeenCalled();
    expect(onInsertPreset).toHaveBeenCalledWith({
      componentType: 'Table',
      table: expect.objectContaining({
        selectedFieldKeys: ['id'],
        rowKey: 'id',
        metadataSchema: expect.objectContaining({
          source: expect.objectContaining({ id: 'users', label: 'Users' }),
        }),
      }),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens form config step and applies selected metadata fields', async () => {
    const onInsert = vi.fn();
    const onInsertPreset = vi.fn();
    const onClose = vi.fn();
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.listMetadataTableOptions') {
        return { options: [{ value: 'users', label: 'Users' }] };
      }
      if (commandId === 'locode.database.getMetadataTableSchema') {
        return createMetadataSchema();
      }
      return undefined;
    });

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Form', 'data-entry'), createContract('Button')]}
        pageSchema={createPageSchema()}
        pluginContext={{ commands: { execute } }}
        onInsert={onInsert}
        onInsertPreset={onInsertPreset}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByText('Form'));

    const panel = await screen.findByTestId('form-quick-insert-config');
    expect(within(panel).getByText('Configure Form')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(panel).getByTestId('form-quick-insert-metadata')).not.toBeDisabled(),
    );

    selectQuickInsertOption(panel, 'form-quick-insert-metadata', 'Users');

    const idField = await within(panel).findByTestId('form-quick-insert-field-id');
    const nameField = await within(panel).findByTestId('form-quick-insert-field-userName');
    expect((idField as HTMLInputElement).checked).toBe(true);
    expect((nameField as HTMLInputElement).checked).toBe(true);

    fireEvent.click(nameField);
    fireEvent.click(within(panel).getByTestId('form-quick-insert-apply'));

    expect(onInsert).not.toHaveBeenCalled();
    expect(onInsertPreset).toHaveBeenCalledWith({
      componentType: 'Form',
      form: expect.objectContaining({
        selectedFieldKeys: ['id'],
        metadataSchema: expect.objectContaining({
          source: expect.objectContaining({ id: 'users', label: 'Users' }),
        }),
      }),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens model config step, excludes current page, and applies selected page', async () => {
    const onInsert = vi.fn();
    const onInsertPreset = vi.fn();
    const onClose = vi.fn();
    const readFile = vi.fn(async (fileId: string) => {
      if (fileId === 'detail-page') {
        return {
          id: 'detail-page',
          name: 'Detail Page',
          paramsSchema: {
            recordId: { kind: 'string' },
          },
          body: [],
        };
      }
      return undefined;
    });

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Model', 'layout'), createContract('Button')]}
        pageSchema={{
          ...createPageSchema(),
          id: 'current-page',
          paramsSchema: { recordId: { kind: 'string' } },
        }}
        pluginContext={{
          filesystem: {
            queryFileOptions: vi.fn(() => [
              { rawValue: 'current-page-node', remoteId: 'current-page', label: 'Current Page' },
              { rawValue: 'detail-page-node', remoteId: 'detail-page', label: 'Detail Page' },
            ]),
            readFile,
          },
        }}
        onInsert={onInsert}
        onInsertPreset={onInsertPreset}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByText('Model'));

    const panel = await screen.findByTestId('model-quick-insert-config');
    expect(within(panel).getByText('Configure Embedded Page')).toBeInTheDocument();
    fireEvent.click(within(panel).getByTestId('model-quick-insert-page'));
    expect(within(panel).queryByRole('option', { name: 'Current Page' })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('option', { name: 'Detail Page' }));

    await within(panel).findByText('{{ params.recordId }}');
    fireEvent.click(within(panel).getByTestId('model-quick-insert-apply'));

    expect(onInsert).not.toHaveBeenCalled();
    expect(onInsertPreset).toHaveBeenCalledWith({
      componentType: 'Model',
      model: expect.objectContaining({
        fileId: 'detail-page',
        pageLabel: 'Detail Page',
        targetPageSchema: expect.objectContaining({
          id: 'detail-page',
          paramsSchema: expect.objectContaining({ recordId: { kind: 'string' } }),
        }),
      }),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps quick search text after returning from table config', async () => {
    const execute = vi.fn(async () => ({ options: [{ value: 'users', label: 'Users' }] }));

    render(
      <ComponentQuickInsertPanel
        contracts={[createContract('Table', 'data-display')]}
        pageSchema={createPageSchema()}
        pluginContext={{ commands: { execute } }}
        onInsertPreset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const searchInput = screen.getByTestId('component-quick-insert-search') as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'tab' } });
    fireEvent.click(screen.getByText('Table'));

    const panel = await screen.findByTestId('table-quick-insert-config');
    fireEvent.click(within(panel).getByTestId('table-quick-insert-back'));

    const restoredSearch = await screen.findByTestId('component-quick-insert-search');
    expect((restoredSearch as HTMLInputElement).value).toBe('tab');
  });
});
