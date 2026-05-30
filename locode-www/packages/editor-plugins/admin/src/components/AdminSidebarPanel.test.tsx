import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { AdminSidebarPanel } from './AdminSidebarPanel';

function createContext(overrides: Partial<SidebarTabRenderContext> = {}): SidebarTabRenderContext {
  return {
    selection: {},
    commands: {},
    environment: {},
    ...overrides,
  };
}

describe('AdminSidebarPanel', () => {
  it('syncs active navigation from active admin workbench view context', () => {
    render(
      <AdminSidebarPanel
        context={createContext({
          file: {
            id: 'workbench:admin.resource.dictionary',
            name: '数据字典',
            type: 'admin.resource.dictionary',
            isWorkbench: true,
          },
        })}
      />,
    );

    expect(screen.getByRole('button', { name: /^数据字典/ })).toHaveClass(
      'admin-sidebar__nav-item--active',
    );
    expect(screen.queryByRole('button', { name: '机构维护' })).not.toBeInTheDocument();
    expect(screen.getByText('资源管理')).toBeInTheDocument();
  });

  it('opens admin view through host workbench command', () => {
    const execute = vi.fn();

    render(
      <AdminSidebarPanel
        context={createContext({
          environment: {
            pluginContext: {
              commands: { execute },
            },
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^用户管理/ }));

    expect(execute).toHaveBeenCalledWith('admin.openView', {
      viewId: 'admin.system.user',
    });
  });
});
