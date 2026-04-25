import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentContract, ContextValueSchema, PageSchema } from '@shenbi/schema';
import { i18n } from '@shenbi/i18n';
import { ComponentQuickInsertPanel } from './ComponentQuickInsertPanel';

function createContract(componentType: string, category = 'general'): ComponentContract {
  return {
    componentType,
    category,
    icon: componentType === 'Table' ? 'Table' : 'MousePointer2',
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

    fireEvent.click(screen.getByText('Button'));

    expect(onInsert).toHaveBeenCalledWith('Button');
    expect(onClose).toHaveBeenCalledTimes(1);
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
