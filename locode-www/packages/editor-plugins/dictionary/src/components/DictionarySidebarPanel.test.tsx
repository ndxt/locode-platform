import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DictionarySidebarPanel } from './DictionarySidebarPanel';

afterEach(cleanup);
const labels = [
  '数据与资源',
  '业务模块',
  '数据字典',
  '校验规则',
  '角色管理',
  '权限管理',
  '权限表达式',
  '常量',
];

describe('configuration navigation', () => {
  it('keeps eight ordered entries and removes the database file panel', () => {
    render(<DictionarySidebarPanel context={{ environment: {} } as any} />);
    const nav = screen.getByRole('navigation', { name: '配置与管理' });
    expect(
      [...nav.querySelectorAll('.dictionary-sidebar__nav-label')].map((node) => node.textContent),
    ).toEqual(labels);
    expect(screen.queryByRole('region', { name: '数据库' })).toBeNull();
    expect(screen.queryByText('数据范围')).toBeNull();
  });

  it('opens resources by default and business configuration from its existing button', () => {
    const execute = vi.fn();
    render(
      <DictionarySidebarPanel
        context={{ environment: { pluginContext: { commands: { execute } } } } as any}
      />,
    );
    expect(execute).toHaveBeenCalledWith('workbench.openView', {
      viewId: 'dictionary.resources',
      label: '数据与资源',
    });
    fireEvent.click(screen.getByRole('button', { name: /业务模块/ }));
    expect(execute).toHaveBeenLastCalledWith('workbench.openView', {
      viewId: 'permission.menu',
      label: '业务模块',
    });
  });

  it('preserves an externally opened business tab and follows tab selection', () => {
    const execute = vi.fn();
    const context = {
      file: { type: 'permission.menu', isWorkbench: true },
      environment: { pluginContext: { commands: { execute } } },
    };
    const { rerender } = render(<DictionarySidebarPanel context={context as any} />);
    expect(execute).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /业务模块/ }).className).toContain('--active');
    rerender(
      <DictionarySidebarPanel
        context={{ ...context, file: { type: 'permission.grant', isWorkbench: true } } as any}
      />,
    );
    expect(screen.getByRole('button', { name: /权限管理/ }).className).toContain('--active');
  });
});
