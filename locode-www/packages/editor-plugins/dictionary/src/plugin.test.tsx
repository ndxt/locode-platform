import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DictionaryManagementView } from './components/DictionaryManagementView';
import { createDictionaryPlugin } from './plugin';

const DETAIL_SCROLL_TO_END = 35964;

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

function getDetailRowByText(text: string): HTMLElement {
  const detailTable = screen.getByTestId('dictionary-detail-table');
  const detailText = within(detailTable).getAllByText(text)[0];
  return detailText.closest('.dictionary-detail-table__row') as HTMLElement;
}

function getDetailRowTexts(): string[] {
  return Array.from(document.querySelectorAll('.dictionary-detail-table__row')).map(
    (row) => row.textContent ?? '',
  );
}

function getDetailRowOrders(): string[] {
  return Array.from(document.querySelectorAll('.dictionary-detail-table__order-number')).map(
    (order) => order.textContent ?? '',
  );
}

function getDetailVirtualSpacer(): HTMLElement {
  return document.querySelector('.dictionary-detail-table__virtual-spacer') as HTMLElement;
}

function scrollDetailTableTo(scrollTop: number) {
  const detailBody = document.querySelector('.dictionary-detail-table__body') as HTMLElement;
  detailBody.scrollTop = scrollTop;
  fireEvent.scroll(detailBody);
}

function getDetailOrderCellByText(text: string): HTMLElement {
  return getDetailRowByText(text).querySelector('.dictionary-detail-table__order') as HTMLElement;
}

function createDragDataTransfer() {
  return {
    dropEffect: '',
    effectAllowed: '',
    getData: vi.fn(),
    setData: vi.fn(),
  };
}

function dragDetailRow(sourceRow: HTMLElement, targetRow: HTMLElement, offsetY: number) {
  const top = 100;
  const height = 36;
  Object.defineProperty(targetRow, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      bottom: top + height,
      height,
      left: 0,
      right: 800,
      top,
      width: 800,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }),
  });

  const dataTransfer = createDragDataTransfer();
  const dragStartEvent = createEvent.dragStart(sourceRow, { dataTransfer });
  const dragOverEvent = createEvent.dragOver(targetRow, { dataTransfer });
  const dropEvent = createEvent.drop(targetRow, { dataTransfer });

  Object.defineProperty(dragStartEvent, 'clientY', { value: top + offsetY });
  Object.defineProperty(dragOverEvent, 'clientY', { value: top + offsetY });
  Object.defineProperty(dropEvent, 'clientY', { value: top + offsetY });

  fireEvent(sourceRow, dragStartEvent);
  fireEvent(targetRow, dragOverEvent);
  fireEvent(targetRow, dropEvent);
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
    expect(within(detailTable).getByText('WORKDAY')).toBeTruthy();
    expect(within(detailTable).getByText('工作日加班')).toBeTruthy();
    expect(within(detailTable).queryByDisplayValue('WORKDAY')).toBeNull();
  });

  it('switches the right summary and details when another dictionary is selected', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    expect(screen.getByText('类别：树形')).toBeTruthy();
    expect(screen.getByText('NEWS_WATER')).toBeTruthy();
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

    const savedNameText = within(detailTable).getByText('调休加班');
    const savedRow = savedNameText.closest('.dictionary-detail-table__row') as HTMLElement;
    fireEvent.click(within(savedRow).getByTitle('编辑明细'));
    const savedNameInput = within(savedRow).getByDisplayValue('调休加班');

    fireEvent.change(savedNameInput, { target: { value: '临时名称' } });
    fireEvent.click(within(savedRow).getByTitle('取消编辑明细'));
    expect(within(detailTable).getByText('调休加班')).toBeTruthy();

    fireEvent.click(within(savedRow).getByTitle('删除明细'));
    expect(within(detailTable).queryByText('调休加班')).toBeNull();
  });

  it('does not render a field header editor in the detail panel', () => {
    render(<DictionaryManagementView />);

    expect(screen.queryByText('字段表头')).toBeNull();
    expect(within(screen.getByTestId('dictionary-detail-table')).getByText('名称')).toBeTruthy();
  });

  it('supports drag sorting detail rows', () => {
    render(<DictionaryManagementView />);

    const sourceRow = getDetailRowByText('HOLIDAY');
    const targetRow = getDetailRowByText('WORKDAY');

    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('HOLIDAY');
    expect(rowTexts[1]).toContain('WORKDAY');
    expect(rowTexts[2]).toContain('WEEKEND');
  });

  it('supports dragging a detail row to the last position', () => {
    render(<DictionaryManagementView />);

    const sourceRow = getDetailRowByText('WEEKEND');
    const targetRow = getDetailRowByText('HOLIDAY');

    dragDetailRow(sourceRow, targetRow, 32);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('WORKDAY');
    expect(rowTexts[1]).toContain('HOLIDAY');
    expect(rowTexts[2]).toContain('WEEKEND');
  });

  it('renders tree details with indentation and blocks deleting a parent detail', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const childText = screen.getByText('NEWS_WATER');
    expect((childText.closest('span') as HTMLElement).style.paddingLeft).toBe('');
    expect(getDetailOrderCellByText('NEWS_WATER').style.paddingLeft).toBe('18px');
    expect(getDetailRowOrders()[1]).toBe('2');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    const parentText = within(detailTable).getAllByText('NEWS')[0];
    const parentRow = parentText.closest('.dictionary-detail-table__row') as HTMLElement;
    fireEvent.click(within(parentRow).getByTitle('删除明细'));

    expect(within(detailTable).getAllByText('NEWS').length).toBeGreaterThan(0);
    expect(screen.getByText('NEWS_WATER')).toBeTruthy();
  });

  it('supports same-level drag sorting in tree details', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const sourceRow = getDetailRowByText('NEWS_POLICY');
    const targetRow = getDetailRowByText('NEWS_WATER');

    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('NEWS');
    expect(rowTexts[1]).toContain('NEWS_POLICY');
    expect(rowTexts[2]).toContain('NEWS_WATER');
    expect(rowTexts[3]).toContain('SERVICE');
    expect(getDetailRowOrders()).toEqual(['1', '2', '3', '4']);
  });

  it('supports moving a tree detail under a parent through the center drop zone', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const sourceRow = getDetailRowByText('SERVICE');
    const targetRow = getDetailRowByText('NEWS');

    dragDetailRow(sourceRow, targetRow, 18);

    const serviceText = screen.getByText('SERVICE');
    expect((serviceText.closest('span') as HTMLElement).style.paddingLeft).toBe('');
    expect(getDetailOrderCellByText('SERVICE').style.paddingLeft).toBe('18px');
    expect(getDetailRowTexts()[3]).toContain('SERVICE');
    expect(getDetailRowOrders()).toEqual(['1', '2', '3', '4']);
  });

  it('supports moving a tree child back to the root through the lower drop line', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const sourceRow = getDetailRowByText('NEWS_WATER');
    const targetRow = getDetailRowByText('SERVICE');

    dragDetailRow(sourceRow, targetRow, 32);

    const waterText = screen.getByText('NEWS_WATER');
    expect((waterText.closest('span') as HTMLElement).style.paddingLeft).toBe('');
    expect(getDetailOrderCellByText('NEWS_WATER').style.paddingLeft).toBe('0px');

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('NEWS');
    expect(rowTexts[1]).toContain('NEWS_POLICY');
    expect(rowTexts[2]).toContain('SERVICE');
    expect(rowTexts[3]).toContain('NEWS_WATER');
    expect(getDetailRowOrders()).toEqual(['1', '2', '3', '4']);
  });

  it('blocks moving a tree parent under its descendant', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('南京智慧水务CMS');

    const rowTextsBefore = getDetailRowTexts();
    const sourceRow = getDetailRowByText('NEWS');
    const targetRow = getDetailRowByText('NEWS_WATER');

    dragDetailRow(sourceRow, targetRow, 18);

    expect(getDetailRowTexts()).toEqual(rowTextsBefore);
  });

  it('virtualizes 1000 list rows and keeps drag sorting available', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('大数据列表字典');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    expect(within(detailTable).getByText('列表项 0001')).toBeTruthy();
    expect(within(detailTable).queryByText('列表项 1000')).toBeNull();
    expect(getDetailVirtualSpacer().style.height).toBe('36000px');

    const sourceRow = getDetailRowByText('列表项 0003');
    const targetRow = getDetailRowByText('列表项 0001');
    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('列表项 0003');
    expect(rowTexts[1]).toContain('列表项 0001');
    expect(rowTexts[2]).toContain('列表项 0002');

    scrollDetailTableTo(DETAIL_SCROLL_TO_END);
    expect(within(detailTable).getByText('列表项 1000')).toBeTruthy();
  });

  it('virtualizes 1000 tree rows and keeps tree drag sorting available', () => {
    render(<DictionaryManagementView />);

    clickCatalogRow('大数据树形字典');

    const detailTable = screen.getByTestId('dictionary-detail-table');
    expect(within(detailTable).getByText('树节点 01')).toBeTruthy();
    expect(within(detailTable).getByText('树节点 01-01')).toBeTruthy();
    expect(within(detailTable).queryByText('树节点 20-49')).toBeNull();
    expect(getDetailVirtualSpacer().style.height).toBe('36000px');

    const sourceRow = getDetailRowByText('树节点 01-02');
    const targetRow = getDetailRowByText('树节点 01-01');
    dragDetailRow(sourceRow, targetRow, 4);

    const rowTexts = getDetailRowTexts();
    expect(rowTexts[0]).toContain('树节点 01');
    expect(rowTexts[1]).toContain('树节点 01-02');
    expect(rowTexts[2]).toContain('树节点 01-01');

    scrollDetailTableTo(DETAIL_SCROLL_TO_END);
    expect(within(detailTable).getByText('树节点 20-49')).toBeTruthy();
  });
});
