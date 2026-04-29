import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DictionaryManagementView } from './components/DictionaryManagementView';
import { createDictionaryPlugin } from './plugin';

vi.mock('antd', async () => {
  const actual = await vi.importActual<typeof import('antd')>('antd');
  return {
    ...actual,
    message: {
      ...actual.message,
      success: vi.fn(),
      warning: vi.fn(),
    },
  };
});

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    value: ResizeObserverMock,
  });
});

afterEach(() => {
  cleanup();
});

function clickCatalogRow(catalogName: string) {
  const catalogNameText = screen.getByText(catalogName);
  const catalogRow = catalogNameText.closest('.dictionary-catalog-table__row') as HTMLElement;
  fireEvent.click(catalogRow);
}

describe('createDictionaryPlugin', () => {
  it('contributes dictionary activity, sidebar panel, and workbench views', () => {
    const plugin = createDictionaryPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['dict']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'dictionary',
    });
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['dictionary']);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'dictionary.dict',
      'dictionary.validation',
      'dictionary.permissionExpression',
      'dictionary.constant',
    ]);
  });

  it('registers dictionary.dict as the first management view', () => {
    const plugin = createDictionaryPlugin();
    const view = plugin.contributes?.workbenchViews?.[0];
    const rendered = view?.render?.({} as never);

    expect(view?.id).toBe('dictionary.dict');
    expect((rendered as { type?: unknown }).type).toBe(DictionaryManagementView);
  });
});

describe('DictionaryManagementView', () => {
  it('renders filters, the mock catalog list, and the default details', () => {
    render(<DictionaryManagementView />);

    expect(screen.getByTestId('dictionary-management')).toBeTruthy();
    expect(screen.getByPlaceholderText('请输入字典编码')).toBeTruthy();
    expect(screen.getByPlaceholderText('请输入字典名称')).toBeTruthy();

    const catalogTable = screen.getByTestId('dictionary-catalog-table');
    expect(within(catalogTable).getByText('加班类别')).toBeTruthy();
    expect(within(catalogTable).getByText('人员状态')).toBeTruthy();

    const detailTable = screen.getByTestId('dictionary-detail-table');
    expect(within(detailTable).getByDisplayValue('WORKDAY')).toBeTruthy();
    expect(within(detailTable).getByDisplayValue('工作日加班')).toBeTruthy();
  });

  it('switches the right summary and details when another dictionary is selected', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    expect(screen.getByText('类别：树形')).toBeTruthy();
    expect(screen.getByText('树形明细按父级代码缩进显示')).toBeTruthy();
    expect(screen.getByDisplayValue('NEWS_WATER')).toBeTruthy();
  });

  it('filters by dictionary name and reset restores the catalog list', () => {
    render(<DictionaryManagementView />);

    fireEvent.change(screen.getByPlaceholderText('请输入字典名称'), {
      target: { value: '人员状态' },
    });
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }));

    const catalogTable = screen.getByTestId('dictionary-catalog-table');
    expect(within(catalogTable).getByText('人员状态')).toBeTruthy();
    expect(within(catalogTable).queryByText('南京智慧水务CMS')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /重置/ })[0]);

    expect(within(catalogTable).getByText('南京智慧水务CMS')).toBeTruthy();
  });

  it('adds, edits, saves, resets, and deletes a detail row', () => {
    render(<DictionaryManagementView />);

    fireEvent.click(screen.getByRole('button', { name: /新增明细/ }));

    const detailTable = screen.getByTestId('dictionary-detail-table');
    const newNameInput = within(detailTable).getByDisplayValue('新建明细');
    const newRow = newNameInput.closest('.dictionary-detail-table__row') as HTMLElement;

    fireEvent.change(newNameInput, { target: { value: '调休加班' } });
    fireEvent.click(within(newRow).getByTitle('保存明细'));

    const savedNameInput = within(detailTable).getByDisplayValue('调休加班');
    const savedRow = savedNameInput.closest('.dictionary-detail-table__row') as HTMLElement;

    fireEvent.change(savedNameInput, { target: { value: '临时名称' } });
    fireEvent.click(within(savedRow).getByTitle('重置明细'));
    expect(within(detailTable).getByDisplayValue('调休加班')).toBeTruthy();

    fireEvent.click(within(savedRow).getByTitle('删除明细'));
    expect(within(detailTable).queryByDisplayValue('调休加班')).toBeNull();
  });

  it('updates detail table headers from the field label editor', () => {
    render(<DictionaryManagementView />);

    fireEvent.change(screen.getByDisplayValue('名称'), { target: { value: '显示文本' } });

    expect(
      within(screen.getByTestId('dictionary-detail-table')).getByText('显示文本'),
    ).toBeTruthy();
  });

  it('renders tree details with indentation and blocks deleting a parent detail', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const childInput = screen.getByDisplayValue('NEWS_WATER');
    expect((childInput.closest('span') as HTMLElement).style.paddingLeft).toBe('18px');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    const parentInput = within(detailTable).getAllByDisplayValue('NEWS')[0];
    const parentRow = parentInput.closest('.dictionary-detail-table__row') as HTMLElement;
    fireEvent.click(within(parentRow).getByTitle('删除明细'));

    expect(within(detailTable).getAllByDisplayValue('NEWS').length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('NEWS_WATER')).toBeTruthy();
  });
});
