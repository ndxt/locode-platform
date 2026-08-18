/* @vitest-environment jsdom */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { DocumentsShell } from './DocumentsShell';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
}

describe('DocumentsShell', () => {
  it('shows the application name in the header brand next to the logo', () => {
    const backend = {
      applicationId: 'app-1',
      request: vi.fn(async () => ({ data: [] })),
    };
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <DocumentsShell
          status="unauthenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="考勤管理系统"
          editable={false}
          backend={backend}
        />,
      );
    });

    const brand = container.querySelector('.documents-header__brand');
    expect(brand).toBeTruthy();
    expect(brand?.textContent).toContain('考勤管理系统');

    act(() => {
      root.unmount();
    });
  });

  it('resolves the application name from the backend when only the application id is present', async () => {
    const backend = {
      applicationId: 'app-1',
      request: vi.fn(async (path: string) => {
        if (path === '/app/info/app-1') {
          return { appName: '考勤管理系统' };
        }
        if (path === '/pm/help/tree/app-1') {
          return { data: [] };
        }
        return { data: [] };
      }),
    };
    const container = document.createElement('div');
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <DocumentsShell
          status="unauthenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="   "
          editable={false}
          backend={backend}
        />,
      );
      await Promise.resolve();
    });

    const brand = container.querySelector('.documents-header__brand');
    expect(brand).toBeTruthy();
    expect(brand?.textContent).toContain('考勤管理系统');
    expect(brand?.textContent).not.toContain('app-1');

    act(() => {
      root.unmount();
    });
  });

  it('defers tree and application name requests while auth status is checking', async () => {
    const backend = {
      applicationId: 'app-1',
      request: vi.fn(async () => ({ data: [] })),
    };
    const container = document.createElement('div');
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <DocumentsShell
          status="checking"
          onLogin={vi.fn()}
          applicationId="app-1"
          editable={false}
          backend={backend}
        />,
      );
      await Promise.resolve();
    });

    expect(backend.request).not.toHaveBeenCalled();
    expect(container.querySelector('.documents-page')).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it('loads the tree only once per application when backend identity changes', async () => {
    const makeBackend = () => ({
      applicationId: 'app-1',
      request: vi.fn(async (path: string) => {
        if (path === '/pm/help/tree/app-1') {
          return { data: [{ id: 'doc-1', name: 'Doc 1' }] };
        }
        return { data: [] };
      }),
    });
    const countTreeCalls = (request: ReturnType<typeof vi.fn>) =>
      request.mock.calls.filter(([path]) => String(path).includes('/pm/help/tree')).length;
    const container = document.createElement('div');
    const root = createRoot(container);

    const firstBackend = makeBackend();
    await act(async () => {
      root.render(
        <DocumentsShell
          status="authenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="应用"
          editable={false}
          backend={firstBackend}
        />,
      );
      await Promise.resolve();
    });
    expect(countTreeCalls(firstBackend.request)).toBe(1);

    // Auth settling recreates the backend/request identity; the tree must not reload.
    const secondBackend = makeBackend();
    await act(async () => {
      root.render(
        <DocumentsShell
          status="authenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="应用"
          editable={false}
          backend={secondBackend}
        />,
      );
      await Promise.resolve();
    });

    expect(countTreeCalls(firstBackend.request)).toBe(1);
    expect(countTreeCalls(secondBackend.request)).toBe(0);

    act(() => {
      root.unmount();
    });
  });
});
