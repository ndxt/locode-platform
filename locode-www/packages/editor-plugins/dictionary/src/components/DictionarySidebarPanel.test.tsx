import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DictionarySidebarPanel } from './DictionarySidebarPanel';

vi.mock('@shenbi/editor-plugin-database-er', () => ({
  DatabaseSidebarPanel: () => <div data-testid="database-sidebar-panel">数据库列表</div>,
}));

describe('DictionarySidebarPanel', () => {
  it('展示数据与资源标题、数据字典子项和数据库区域', () => {
    render(<DictionarySidebarPanel context={{ environment: {} } as any} />);

    expect(screen.getByText('数据与资源')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '数据与资源' })).toBeTruthy();
    expect(screen.getByText('数据字典')).toBeTruthy();
    expect(screen.getByRole('region', { name: '数据库' })).toBeTruthy();
    expect(screen.getByTestId('database-sidebar-panel').textContent).toBe('数据库列表');
  });
});
