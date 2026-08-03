import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  SystemPickerRuntimeProvider,
  UnitPicker,
  UserPicker,
} from '../../../locode-shell/src/locode/system-pickers';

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

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

function directoryFetcher(options?: { fail?: boolean }): typeof fetch {
  return vi.fn<typeof fetch>(async (input) => {
    if (options?.fail) {
      return new Response(JSON.stringify({ code: 503, message: '系统目录暂不可用' }), {
        status: 200,
      });
    }
    const url = String(input);
    const rows = url.includes('/sys/user')
      ? [{ userCode: 'U001', userName: '张三', loginName: 'zhangsan' }]
      : [
          { unitCode: 'ROOT', unitName: '总部' },
          { unitCode: 'DEV', unitName: '研发部', parentUnit: 'ROOT' },
        ];
    return new Response(JSON.stringify({ code: 0, data: { objList: rows } }), {
      status: 200,
    });
  });
}

describe('system pickers', () => {
  it('loads and returns system userCode values in single-select mode', async () => {
    const onChange = vi.fn();
    const fetcher = directoryFetcher();
    render(
      <SystemPickerRuntimeProvider fetcher={fetcher} topUnit="tenant-a">
        <UserPicker onChange={onChange} />
      </SystemPickerRuntimeProvider>,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByText('张三'));

    expect(onChange).toHaveBeenCalledWith('U001');
    expect(screen.getAllByText('zhangsan').length).toBeGreaterThan(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('returns unitCode arrays in multiple mode and reloads after tenant changes', async () => {
    const onChange = vi.fn();
    const fetcher = directoryFetcher();
    const view = render(
      <SystemPickerRuntimeProvider fetcher={fetcher} topUnit="tenant-a">
        <UnitPicker mode="multiple" treeDefaultExpandAll onChange={onChange} />
      </SystemPickerRuntimeProvider>,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    const unitOptions = await screen.findAllByText('研发部');
    fireEvent.click(unitOptions.at(-1)!);
    expect(onChange).toHaveBeenCalledWith(['DEV']);

    view.rerender(
      <SystemPickerRuntimeProvider fetcher={fetcher} topUnit="tenant-b">
        <UnitPicker mode="multiple" treeDefaultExpandAll onChange={onChange} />
      </SystemPickerRuntimeProvider>,
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  });

  it('shows system API errors and disables free entry', async () => {
    render(
      <SystemPickerRuntimeProvider fetcher={directoryFetcher({ fail: true })} topUnit="tenant-a">
        <UserPicker showSearch />
      </SystemPickerRuntimeProvider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('系统目录暂不可用');
    expect(screen.getByRole('combobox')).toBeDisabled();
  });
});
