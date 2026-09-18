// @vitest-environment jsdom
import React, { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { IssuesSidebarSections } from './IssuesSidebarSections';

afterEach(cleanup);

function fixture(saved?: unknown, read?: () => Promise<unknown>) {
  const persistence = {
    getJSON: vi.fn(read ?? (async () => saved)),
    setJSON: vi.fn(async () => undefined),
  };
  const context = {
    environment: { pluginContext: { persistence } },
  } as unknown as SidebarTabRenderContext;
  const unmount = vi.fn();
  function RunningTree() {
    const [count, setCount] = useState(0);
    useEffect(() => unmount, []);
    return <button onClick={() => setCount(count + 1)}>测试进度 {count}</button>;
  }
  const props = {
    context,
    secondary: { id: 'test-center', label: '测试中心', render: () => <RunningTree /> },
  };
  return { props, persistence, unmount };
}

describe('Issues sidebar sections', () => {
  it('starts at 40/60, resizes with the keyboard, and collapses without unmounting tests', async () => {
    const f = fixture();
    const view = render(<IssuesSidebarSections {...f.props}>导航</IssuesSidebarSections>);
    const separator = view.getByRole('separator');
    expect(separator.getAttribute('aria-valuenow')).toBe('40');
    fireEvent.keyDown(separator, { key: 'ArrowDown' });
    expect(separator.getAttribute('aria-valuenow')).toBe('45');
    fireEvent.click(view.getByRole('button', { name: '测试进度 0' }));
    fireEvent.click(view.getByRole('button', { name: '测试中心' }));
    expect(view.queryByRole('button', { name: '测试进度 1' })).toBeNull();
    expect(view.container.textContent).toContain('测试进度 1');
    expect(f.unmount).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(f.persistence.setJSON).toHaveBeenLastCalledWith(
        'issues',
        'sidebar-layout:test-center',
        {
          ratio: 0.45,
          primaryCollapsed: false,
          secondaryCollapsed: true,
        },
      ),
    );
    fireEvent.click(view.getByRole('button', { name: '测试中心' }));
    expect(view.getByRole('button', { name: '测试进度 1' })).toBeTruthy();
    fireEvent.keyDown(separator, { key: 'Home' });
    expect(separator.getAttribute('aria-valuenow')).toBe('15');
    fireEvent.keyDown(separator, { key: 'End' });
    expect(separator.getAttribute('aria-valuenow')).toBe('85');
  });

  it('restores scoped layout but does not write defaults during hydration', async () => {
    const f = fixture({ ratio: 0.6, primaryCollapsed: true, secondaryCollapsed: false });
    const view = render(<IssuesSidebarSections {...f.props}>导航</IssuesSidebarSections>);
    await waitFor(() =>
      expect(view.getByRole('button', { name: 'Issues' }).getAttribute('aria-expanded')).toBe(
        'false',
      ),
    );
    expect(f.persistence.setJSON).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Issues' }));
    expect(view.getByRole('separator').getAttribute('aria-valuenow')).toBe('60');
    const next = fixture();
    view.rerender(<IssuesSidebarSections {...next.props}>另一工作区</IssuesSidebarSections>);
    await waitFor(() =>
      expect(view.getByRole('separator').getAttribute('aria-valuenow')).toBe('40'),
    );
  });

  it('does not let a late saved layout overwrite a user action', async () => {
    let resolve!: (value: unknown) => void;
    const f = fixture(
      undefined,
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const view = render(<IssuesSidebarSections {...f.props}>导航</IssuesSidebarSections>);
    fireEvent.keyDown(view.getByRole('separator'), { key: 'ArrowDown' });
    await act(async () => resolve({ ratio: 0.7, primaryCollapsed: true }));
    expect(view.getByRole('separator').getAttribute('aria-valuenow')).toBe('45');
    expect(view.getByRole('button', { name: 'Issues' }).getAttribute('aria-expanded')).toBe('true');
  });
});
