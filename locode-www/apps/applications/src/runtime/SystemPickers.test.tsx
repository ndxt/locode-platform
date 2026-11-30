import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DictionaryPicker,
  SystemPickerRuntimeProvider,
  UnitPicker,
  UnitUserPicker,
  UserPicker,
} from '@shenbi/locode-runtime-components';

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterAll(() => vi.unstubAllGlobals());
afterEach(() => cleanup());

type OptionQueryBody = Record<string, unknown> & { source?: string };

function readRequestBody(init?: RequestInit): OptionQueryBody {
  return JSON.parse(String(init?.body ?? '{}')) as OptionQueryBody;
}

function optionsFetcher(options?: { fail?: boolean }): typeof fetch {
  return vi.fn<typeof fetch>(async (input, init) => {
    expect(String(input)).toBe('/res/options/query');
    expect(init?.method).toBe('POST');
    if (options?.fail) {
      return new Response(JSON.stringify({ code: 503, message: '系统目录暂不可用' }), {
        status: 200,
      });
    }
    const body = readRequestBody(init);
    const rows =
      body.source === 'unit'
        ? [
            { value: 'ROOT', label: '总部' },
            { value: 'DEV', label: '研发部', group: 'ROOT' },
          ]
        : body.source === 'dictionary'
          ? [{ value: 'A', label: '启用' }]
          : body.source === 'unitUser'
            ? [{ value: 'U002', label: '李四', group: 'DEV' }]
            : [{ value: 'U001', label: '张三' }];
    return new Response(
      JSON.stringify({ code: 0, data: { objList: rows, pageDesc: { pageNo: 1 } } }),
      { status: 200 },
    );
  });
}

describe('system pickers', () => {
  it('sends the host application and refreshes options when it changes', async () => {
    const fetcher = optionsFetcher();
    const picker = (applicationId: string) => (
      <SystemPickerRuntimeProvider
        fetcher={fetcher}
        topUnit="tenant-a"
        applicationId={applicationId}
      >
        <DictionaryPicker catalogCode="TEMPLATE_TYPE" topUnit="picker-cache" />
      </SystemPickerRuntimeProvider>
    );
    const view = render(picker('app-a'));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(readRequestBody(vi.mocked(fetcher).mock.calls[0]?.[1])).toMatchObject({
      applicationId: 'app-a',
      catalogCode: 'TEMPLATE_TYPE',
    });
    expect(readRequestBody(vi.mocked(fetcher).mock.calls[0]?.[1])).not.toHaveProperty('topUnit');
    view.rerender(picker('app-b'));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(readRequestBody(vi.mocked(fetcher).mock.calls[1]?.[1])).toMatchObject({
      applicationId: 'app-b',
    });
  });

  it('loads and returns userCode values from the unified options endpoint', async () => {
    const onChange = vi.fn();
    const fetcher = optionsFetcher();
    render(
      <SystemPickerRuntimeProvider fetcher={fetcher} topUnit="tenant-a">
        <UserPicker topUnit="system" onChange={onChange} />
      </SystemPickerRuntimeProvider>,
    );
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByText('张三'));
    expect(onChange).toHaveBeenCalledWith('U001');
    expect(readRequestBody(vi.mocked(fetcher).mock.calls[0]?.[1])).toEqual({
      source: 'user',
      topUnit: 'tenant-a',
      pageNo: 1,
      pageSize: 200,
    });
  });

  it('builds the unit tree from group and reloads for the newly selected tenant', async () => {
    const onChange = vi.fn();
    const fetcher = optionsFetcher();
    const view = render(
      <SystemPickerRuntimeProvider fetcher={fetcher} topUnit="tenant-a">
        <UnitPicker mode="multiple" treeDefaultExpandAll onChange={onChange} />
      </SystemPickerRuntimeProvider>,
    );
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click((await screen.findAllByText('研发部')).at(-1)!);
    expect(onChange).toHaveBeenCalledWith(['DEV']);
    view.rerender(
      <SystemPickerRuntimeProvider fetcher={fetcher} topUnit="tenant-b">
        <UnitPicker mode="multiple" treeDefaultExpandAll onChange={onChange} />
      </SystemPickerRuntimeProvider>,
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetcher).mock.calls.map(([, init]) => readRequestBody(init).topUnit)).toEqual([
      'tenant-a',
      'tenant-b',
    ]);
  });

  it('supports dictionary and formula-only unit-user queries', async () => {
    const fetcher = optionsFetcher();
    render(
      <SystemPickerRuntimeProvider fetcher={fetcher}>
        <DictionaryPicker catalogCode="orderStatus" />
        <UnitUserPicker formulaCode="managedUsers" calcParams={{ region: 'east' }} />
      </SystemPickerRuntimeProvider>,
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const bodies = vi.mocked(fetcher).mock.calls.map((call) => readRequestBody(call[1]));
    expect(bodies).toContainEqual({
      source: 'dictionary',
      catalogCode: 'orderStatus',
      pageNo: 1,
      pageSize: 200,
    });
    expect(bodies).toContainEqual({
      source: 'unitUser',
      formulaCode: 'managedUsers',
      calcParams: { region: 'east' },
      pageNo: 1,
      pageSize: 200,
    });
  });

  it('debounces remote search and refreshes all server-side user filters', async () => {
    const fetcher = optionsFetcher();
    const onSearch = vi.fn();
    render(
      <SystemPickerRuntimeProvider fetcher={fetcher}>
        <UserPicker
          unitCode="DEV"
          includeSubUnits
          formulaCode="visibleUsers"
          calcParams={{ role: 'developer' }}
          onSearch={onSearch}
        />
      </SystemPickerRuntimeProvider>,
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '李' } });
    expect(onSearch).toHaveBeenCalledWith('李');
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2), { timeout: 1_500 });
    expect(readRequestBody(vi.mocked(fetcher).mock.calls[1]?.[1])).toEqual({
      source: 'user',
      keyword: '李',
      unitCode: 'DEV',
      includeSubUnits: true,
      formulaCode: 'visibleUsers',
      calcParams: { role: 'developer' },
      pageNo: 1,
      pageSize: 200,
    });
  });

  it('rejects missing catalogs and conflicting formulas before fetching', async () => {
    const fetcher = optionsFetcher();
    render(
      <SystemPickerRuntimeProvider fetcher={fetcher}>
        <DictionaryPicker catalogCode="" />
        <UserPicker formula="currentUnit()" formulaCode="savedFormula" />
      </SystemPickerRuntimeProvider>,
    );
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((alert) => alert.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('缺少数据字典编码'),
        expect.stringContaining('不能同时配置'),
      ]),
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('shows unified options API errors and disables free entry', async () => {
    render(
      <SystemPickerRuntimeProvider fetcher={optionsFetcher({ fail: true })} topUnit="tenant-a">
        <UserPicker showSearch />
      </SystemPickerRuntimeProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('系统目录暂不可用');
    expect(screen.getByRole('combobox')).toBeDisabled();
  });
});
