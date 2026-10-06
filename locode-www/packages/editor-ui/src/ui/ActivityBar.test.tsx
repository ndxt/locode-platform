import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Rocket } from 'lucide-react';
import { ActivityBar } from './ActivityBar';
import { resolveActivityBarItems, type ActivityBarItemContribution } from './activitybar-items';

const currentItems: ActivityBarItemContribution[] = [
  { id: 'files', label: '文件', icon: Rocket, order: 30, section: 'main' },
  { id: 'dict', label: '配置与管理', icon: Rocket, order: 60, section: 'main' },
];

describe('ActivityBar', () => {
  it('不再自行注册配置与管理或旧调试导航', () => {
    render(<ActivityBar />);

    const builtinItems = resolveActivityBarItems();
    expect(builtinItems.some((item) => item.id === 'dict' || item.id === 'debug')).toBe(false);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('从当前插件贡献选择默认激活项', () => {
    render(<ActivityBar items={currentItems} />);

    const activeButton = screen.getByLabelText('文件');
    expect(activeButton).toHaveAttribute('aria-pressed', 'true');
    expect(activeButton).not.toHaveAttribute('title');
    expect(screen.getByLabelText('配置与管理')).toHaveAttribute('aria-pressed', 'false');
  });

  it('隐藏活动项不渲染，但仍保留在贡献解析结果中', () => {
    const items: ActivityBarItemContribution[] = [
      {
        id: 'hidden-item',
        label: 'Hidden Item',
        icon: Rocket,
        order: 1,
        hidden: true,
        section: 'main',
      },
    ];

    expect(resolveActivityBarItems(items).some((item) => item.id === 'hidden-item')).toBe(true);
    render(<ActivityBar items={items} />);

    expect(screen.queryByLabelText('Hidden Item')).toBeNull();
  });

  it('支持新增自定义图标项', () => {
    const items: ActivityBarItemContribution[] = [
      {
        id: 'rocket',
        label: 'Rocket',
        icon: Rocket,
        order: 99,
        section: 'main',
      },
    ];
    render(<ActivityBar items={items} />);

    expect(screen.getByLabelText('Rocket')).toBeInTheDocument();
  });

  it('renders badge content provided by a custom activity icon component', () => {
    function IconWithBadge() {
      return (
        <span className="relative inline-flex">
          <Rocket size={24} strokeWidth={1.5} />
          <span aria-label="未读消息 12">12</span>
        </span>
      );
    }

    const items: ActivityBarItemContribution[] = [
      {
        id: 'members',
        label: '项目组员',
        icon: IconWithBadge,
        order: 99,
        section: 'main',
      },
    ];

    render(<ActivityBar items={items} />);

    expect(screen.getByLabelText('项目组员')).toBeInTheDocument();
    expect(screen.getByLabelText('未读消息 12')).toBeInTheDocument();
  });

  it('按工作区模式过滤活动栏入口', () => {
    const items: ActivityBarItemContribution[] = [
      {
        id: 'admin-entry',
        modeId: 'admin',
        label: '后台管理入口',
        icon: Rocket,
        order: 1,
        section: 'main',
      },
    ];

    const { rerender } = render(<ActivityBar items={items} modeId="admin" />);
    expect(screen.getByLabelText('后台管理入口')).toBeInTheDocument();

    rerender(<ActivityBar items={items} modeId="ide" />);
    expect(screen.queryByLabelText('后台管理入口')).toBeNull();
  });

  it('admin 模式下保留 admin 默认激活项', () => {
    const items: ActivityBarItemContribution[] = [
      {
        id: 'admin-navigation',
        modeId: 'admin',
        label: '后台导航',
        icon: Rocket,
        active: true,
        order: 1,
        section: 'main',
      },
    ];

    render(<ActivityBar items={items} modeId="admin" />);

    expect(screen.getByLabelText('后台导航')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('搜索')).toBeNull();
  });

  it('搜索图标使用搜索文案', () => {
    const searchItem = resolveActivityBarItems().find((item) => item.id === 'search');

    expect(searchItem?.label).toBe('搜索');
  });

  it('按贡献顺序排列当前主入口，并跳过隐藏入口', () => {
    const resolvedItems = resolveActivityBarItems([
      ...currentItems,
      {
        id: 'hidden-example',
        label: '隐藏示例',
        icon: Rocket,
        order: 50,
        hidden: true,
        section: 'main',
      },
      { id: 'issues', label: 'Issues', icon: Rocket, order: 90, section: 'main' },
      { id: 'ai-usage', label: 'AI 使用统计', icon: Rocket, order: 120, section: 'main' },
    ]);

    expect(
      resolvedItems
        .filter((item) => item.section === 'main' && !item.hidden)
        .map((item) => item.id),
    ).toEqual(['files', 'dict', 'issues', 'ai-usage']);
  });

  it('支持覆盖内置图标项并响应选择', () => {
    const onSelectItem = vi.fn();
    const items: ActivityBarItemContribution[] = [
      {
        id: 'search',
        label: '自定义搜索',
        icon: Rocket,
        order: 40,
        section: 'main',
      },
    ];
    render(<ActivityBar items={items} onSelectItem={onSelectItem} />);

    const searchItem = screen.getByLabelText('自定义搜索');
    fireEvent.click(searchItem);
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem.mock.calls[0]?.[0]?.id).toBe('search');
    expect(searchItem).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('搜索')).toBeNull();
  });

  it('点击图标后切换激活态', () => {
    render(<ActivityBar items={currentItems} />);

    const builtinItems = resolveActivityBarItems(currentItems).filter((item) => !item.hidden);
    const activeItem = builtinItems.find((item) => item.active) ?? builtinItems[0]!;
    const inactiveItem = builtinItems.find(
      (item) => item.section === activeItem.section && item.id !== activeItem.id,
    )!;
    const activeButton = screen.getByLabelText(activeItem.label);
    const inactiveButton = screen.getByLabelText(inactiveItem.label);
    expect(activeButton).toHaveAttribute('aria-pressed', 'true');
    expect(inactiveButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(inactiveButton);
    expect(inactiveButton).toHaveAttribute('aria-pressed', 'true');
    expect(activeButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('点击时会透传 onSelectItem 回调', () => {
    const onSelectItem = vi.fn();
    render(<ActivityBar items={currentItems} onSelectItem={onSelectItem} />);

    const targetItem = resolveActivityBarItems(currentItems).filter((item) => !item.hidden)[1]!;
    fireEvent.click(screen.getByLabelText(targetItem.label));
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem.mock.calls[0]?.[0]?.id).toBe(targetItem.id);
  });

  it('支持通过拖拽调整主工具栏顺序', () => {
    const onOrderChange = vi.fn();
    render(<ActivityBar items={currentItems} onOrderChange={onOrderChange} />);

    const builtinItems = resolveActivityBarItems(currentItems).filter((item) => !item.hidden);
    const firstMainItem = builtinItems.find((item) => (item.section ?? 'main') === 'main')!;
    const secondMainItem = builtinItems.find(
      (item) => (item.section ?? 'main') === 'main' && item.id !== firstMainItem.id,
    )!;
    const firstButton = screen.getByLabelText(firstMainItem.label);
    const secondButton = screen.getByLabelText(secondMainItem.label);

    fireEvent.dragStart(secondButton, {
      dataTransfer: {
        effectAllowed: '',
        setData: vi.fn(),
      },
    });
    fireEvent.dragOver(firstButton, {
      dataTransfer: {
        dropEffect: '',
      },
    });
    fireEvent.drop(firstButton);

    expect(onOrderChange).toHaveBeenCalledWith(
      expect.objectContaining({
        main: expect.arrayContaining([firstMainItem.id, secondMainItem.id]),
      }),
    );
    expect(onOrderChange.mock.calls[0]?.[0]?.main?.[0]).toBe(secondMainItem.id);
    expect(onOrderChange.mock.calls[0]?.[0]?.main?.[1]).toBe(firstMainItem.id);
  });

  it('按缓存顺序渲染 activity bar 图标', () => {
    const builtinItems = resolveActivityBarItems(currentItems).filter((item) => !item.hidden);
    const mainItems = builtinItems.filter((item) => (item.section ?? 'main') === 'main');
    const reversedMainIds = mainItems.map((item) => item.id).reverse();

    render(<ActivityBar items={currentItems} orderOverride={{ main: reversedMainIds }} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName(mainItems.at(-1)!.label);
    expect(buttons[1]).toHaveAccessibleName(mainItems.at(-2)!.label);
  });

  it('缓存顺序之外的新贡献项按声明 order 插入，而不是排到末尾', () => {
    const builtinItems = resolveActivityBarItems(currentItems).filter((item) => !item.hidden);
    const mainItems = builtinItems.filter((item) => (item.section ?? 'main') === 'main');
    const reversedMainIds = mainItems.map((item) => item.id).reverse();
    const newItem: ActivityBarItemContribution = {
      id: 'project-stats',
      label: '项目统计',
      icon: Rocket,
      order: 10,
      section: 'main',
      target: { type: 'action' },
    };

    render(
      <ActivityBar items={[...currentItems, newItem]} orderOverride={{ main: reversedMainIds }} />,
    );

    const buttons = screen.getAllByRole('button');
    // 新贡献的默认 order 比已有项小，应插入最上方。
    expect(buttons[0]).toHaveAccessibleName('项目统计');
    // 覆盖序列本身的相对顺序保持不变
    expect(buttons[1]).toHaveAccessibleName(mainItems.at(-1)!.label);
  });
});
