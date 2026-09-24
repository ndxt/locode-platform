import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { ScenarioRuntimeView } from './ScenarioRuntimeView';

vi.mock('@shenbi/editor-ui', () => ({
  usePageDebugStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      recordActionEvent: vi.fn(),
      createActionDebugController: () => undefined,
      bindRuntime: vi.fn(),
      unbindRuntime: vi.fn(),
      updateRuntimeSnapshot: vi.fn(),
    }),
}));

const schema: PageSchema = {
  id: 'system-picker-preview',
  body: [
    { id: 'user-picker', component: 'UserPicker', props: { placeholder: '选择责任人' } },
    { id: 'unit-picker', component: 'UnitPicker', props: { placeholder: '选择部门' } },
    {
      id: 'dictionary-picker',
      component: 'DictionaryPicker',
      props: { catalogCode: 'orderStatus', placeholder: '选择状态' },
    },
    {
      id: 'unit-user-picker',
      component: 'UnitUserPicker',
      props: { formulaCode: 'managedUsers', placeholder: '选择机构人员' },
    },
  ],
};

describe('ScenarioRuntimeView system pickers', () => {
  it('registers all platform pickers and uses the unified authenticated options endpoint', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(String(input)).toBe('/res/options/query');
      expect(init?.method).toBe('POST');
      const body = JSON.parse(String(init?.body ?? '{}')) as { source?: string };
      const rows =
        body.source === 'user'
          ? [{ value: 'U001', label: '张三' }]
          : body.source === 'unit'
            ? [{ value: 'UNIT1', label: '研发部' }]
            : body.source === 'dictionary'
              ? [{ value: 'A', label: '启用' }]
              : [{ value: 'U002', label: '李四' }];
      return new Response(JSON.stringify({ code: 0, data: { objList: rows } }), {
        status: 200,
      });
    });

    render(
      <ScenarioRuntimeView
        schema={schema}
        designMode
        systemPickerFetcher={fetcher}
        applicationId="app-a"
        topUnit="tenant-a"
      />,
    );

    expect(screen.queryByText('未知组件: UserPicker')).not.toBeInTheDocument();
    expect(screen.queryByText('未知组件: UnitPicker')).not.toBeInTheDocument();
    expect(screen.queryByText('未知组件: DictionaryPicker')).not.toBeInTheDocument();
    expect(screen.queryByText('未知组件: UnitUserPicker')).not.toBeInTheDocument();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
    expect(screen.getByText('选择责任人')).toBeInTheDocument();
    expect(screen.getByText('选择部门')).toBeInTheDocument();
    expect(screen.getByText('选择状态')).toBeInTheDocument();
    expect(screen.getByText('选择机构人员')).toBeInTheDocument();
    const bodies = fetcher.mock.calls.map((call) =>
      JSON.parse(String(call[1]?.body ?? '{}')) as Record<string, unknown>,
    );
    expect(bodies.map((body) => body.source).sort()).toEqual([
      'dictionary',
      'unit',
      'unitUser',
      'user',
    ]);
    expect(bodies.every((body) => !Object.hasOwn(body, 'topUnit'))).toBe(true);
    expect(bodies.every((body) => body.applicationId === 'app-a')).toBe(true);
  });
});
