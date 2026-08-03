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
  ],
};

describe('ScenarioRuntimeView system pickers', () => {
  it('registers both platform pickers and uses the provided authenticated fetcher', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const rows = String(input).includes('/sys/user')
        ? [{ userCode: 'U001', userName: '张三' }]
        : [{ unitCode: 'UNIT1', unitName: '研发部' }];
      return new Response(JSON.stringify({ code: 0, data: { objList: rows } }), {
        status: 200,
      });
    });

    render(
      <ScenarioRuntimeView
        schema={schema}
        designMode
        systemPickerFetcher={fetcher}
        topUnit="tenant-a"
      />,
    );

    expect(screen.queryByText('未知组件: UserPicker')).not.toBeInTheDocument();
    expect(screen.queryByText('未知组件: UnitPicker')).not.toBeInTheDocument();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(screen.getByText('选择责任人')).toBeInTheDocument();
    expect(screen.getByText('选择部门')).toBeInTheDocument();
    expect(fetcher.mock.calls.every(([input]) => String(input).includes('topUnit=tenant-a'))).toBe(
      true,
    );
  });
});
