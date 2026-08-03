/* @vitest-environment jsdom */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { DocumentsShell } from './DocumentsShell';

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
});
