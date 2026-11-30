import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement, useEffect, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ActionChain, PageSchema } from '@shenbi/schema';
import { createMockResolver } from '../__mocks__/resolver';
import { compileSchema } from '../compiler/schema';
import { usePageRuntime } from '../runtime/page-runtime';
import type { PageRuntime } from '../types/contracts';
import { ShenbiPage } from './shenbi-page';

function read(api: string): ActionChain {
  return [{ type: 'callGateway', gatewayFileId: api, method: 'GET' }];
}

function mount(assistant: boolean) {
  const form = { getFieldsValue: () => ({}), setFieldsValue: vi.fn() };
  function Form({ children, onFinish }: { children?: ReactNode; onFinish?: () => void }) {
    return (
      <form
        aria-label="filters"
        onSubmit={(e) => {
          e.preventDefault();
          onFinish?.();
        }}
      >
        {children}
      </form>
    );
  }
  Form.useForm = () => [form];
  function Drawer({ afterOpenChange }: { afterOpenChange?: (open: boolean) => void }) {
    useEffect(() => {
      const id = setTimeout(() => afterOpenChange?.(true), 0);
      return () => clearTimeout(id);
    }, [afterOpenChange]);
    return <div>Query result</div>;
  }
  const resolver = createMockResolver({
    Form,
    Card: ({ extra }) => <section>{extra}</section>,
    Input: (props) => <input aria-label="Search" {...props} />,
    Button: ({ children, onClick }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
    Drawer,
  });
  const page: PageSchema = {
    body: {
      component: 'Form',
      id: 'filter',
      events: { onFinish: read('submit') },
      children: [
        { component: 'Button', children: 'Run manually', events: { onClick: read('button') } },
        {
          component: 'Button',
          children: 'Run with values',
          props: {
            onClick: [
              {
                type: 'callGateway',
                method: 'GET',
                gatewayFileId: 'withValues',
                params: { ready: '{{state.ready}}' },
              },
            ],
          },
        },
        {
          component: 'Card',
          props: {
            extra:
              "{{ state.ready ? { component: 'Drawer', props: { afterOpenChange: () => notify() } } : state.initial }}",
          },
        },
      ],
    },
    state: {
      ready: { default: false },
      // An expression can resolve to a schema-like node carried in ordinary page data.
      initial: {
        default: { component: 'Input', props: { autoFocus: true, onFocus: read('focus') } },
      },
    },
    methods: {
      notify: { body: read('opened') },
      refresh: {
        body: [
          {
            type: 'callGateway',
            method: 'GET',
            gatewayFileId: 'query',
            onSuccess: [{ type: 'setState', key: 'ready', value: '{{response.ready}}' }],
          },
        ],
      },
    },
    ...(assistant
      ? {
          assistantActions: {
            refresh: {
              label: 'Search',
              effect: 'query' as const,
              inputs: [],
              formRef: 'filter',
              method: 'refresh',
            },
          },
        }
      : {}),
  };
  const compiledBody = compileSchema(page.body, resolver);
  const native = vi.fn().mockResolvedValue({ status: 200, data: {}, logs: [] });
  let runtime!: PageRuntime;
  function Harness() {
    runtime = usePageRuntime(page, { assistantEntry: assistant, gatewayExecutor: native });
    return createElement(ShenbiPage, { runtime, resolver, schema: page, compiledBody });
  }
  render(<Harness />);
  return { runtime: () => runtime, native };
}

describe('callbacks on assistant query pages', () => {
  it('opens and updates dynamic slots without dispatching extra actions, then accepts manual click and submit', async () => {
    const { runtime, native } = mount(true);
    expect(screen.getByLabelText('Search')).toBe(document.activeElement);
    expect(native).not.toHaveBeenCalled();
    const query = vi.fn().mockResolvedValue({ status: 200, data: { ready: true }, logs: [] });
    await act(async () => {
      const receipt = await runtime().assistantPage!.execute(
        {
          actionId: 'refresh',
          values: {},
          requestId: 'query-1',
        },
        query,
      );
      expect(receipt.status).toBe('success');
    });
    expect(query.mock.calls.map(([id]) => id)).toEqual(['query']);
    expect(screen.getByText('Query result')).toBeTruthy();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(native).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Run manually' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run with values' }));
    fireEvent.submit(screen.getByRole('form', { name: 'filters' }));
    await waitFor(() =>
      expect(native.mock.calls.map(([id]) => id)).toEqual(['button', 'withValues', 'submit']),
    );
  });

  it('keeps focus and after-open behavior on ordinary pages', async () => {
    const { runtime, native } = mount(false);
    await waitFor(() => expect(native.mock.calls.map(([id]) => id)).toEqual(['focus']));
    act(() => runtime().dispatch({ type: 'SET', key: 'ready', value: true }));
    await waitFor(() => expect(native.mock.calls.map(([id]) => id)).toEqual(['focus', 'opened']));
  });
});
