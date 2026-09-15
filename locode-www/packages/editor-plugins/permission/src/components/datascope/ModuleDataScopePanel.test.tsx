/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { ModuleDataScopePanel } from './ModuleDataScopePanel';
import { refreshDataScopeOptions } from '../permission-state';

vi.mock('../permission-state', () => ({ refreshDataScopeOptions: vi.fn(async () => []) }));
vi.mock('./DataScopeEditForm', () => ({
  DataScopeEditForm: ({ open, moduleId, editing, onSaved }: any) =>
    open ? (
      <button
        data-testid="scope-form"
        data-module={moduleId}
        data-scope={editing?.optScopeCode ?? ''}
        onClick={onSaved}
      >
        模拟保存
      </button>
    ) : null,
}));

let root: Root | undefined;
let container: HTMLDivElement;
beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.clearAllMocks();
});
const scope = (name: string) => ({
  optScopeCode: name,
  scopeName: name,
  moduleId: name,
  filterCondition: '[orders.unit] = {unitCode}',
  scopeMemo: '',
});

describe('embedded business data scopes', () => {
  it('keeps the selected module and record for create/edit and refreshes shared grant options', async () => {
    const request = vi.fn(async () => [scope('机构范围')]);
    const context = { backend: { applicationId: 'app', request } } as unknown as PluginContext;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(<ModuleDataScopePanel context={context} moduleId="business" />),
    );
    expect(request).toHaveBeenCalledWith('/dde/optScope/module/business', undefined);
    await act(async () =>
      container.querySelector<HTMLElement>('[aria-label="修改数据范围"]')!.click(),
    );
    let form = container.querySelector<HTMLElement>('[data-testid="scope-form"]')!;
    expect(form.dataset.module).toBe('business');
    expect(form.dataset.scope).toBe('机构范围');
    await act(async () => form.click());
    expect(refreshDataScopeOptions).toHaveBeenCalledWith(context, true);
    await act(async () =>
      container.querySelector<HTMLElement>('[aria-label="新建数据范围"]')!.click(),
    );
    form = container.querySelector<HTMLElement>('[data-testid="scope-form"]')!;
    expect(form.dataset.module).toBe('business');
    expect(form.dataset.scope).toBe('');
  });

  it('ignores a late scope response after switching businesses', async () => {
    let finishOld!: (value: unknown[]) => void;
    const request = vi.fn((path: string) =>
      path.endsWith('/old')
        ? new Promise<unknown[]>((resolve) => {
            finishOld = resolve;
          })
        : Promise.resolve([scope('新业务范围')]),
    );
    const context = { backend: { applicationId: 'app', request } } as unknown as PluginContext;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(<ModuleDataScopePanel context={context} moduleId="old" />));
    await act(async () => root!.render(<ModuleDataScopePanel context={context} moduleId="new" />));
    await act(async () => finishOld([scope('旧业务范围')]));
    expect(container.textContent).toContain('新业务范围');
    expect(container.textContent).not.toContain('旧业务范围');
  });
});
