import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Button, Form, Input, Select, type FormRule } from 'antd';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { antdResolver, compileSchema, NodeRenderer, ShenbiContext } from '@shenbi/engine';
import type { SchemaNode } from '@shenbi/schema';
import { createMockRuntime } from '../../../../packages/engine/src/__mocks__/runtime';

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: false,
    media,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderForm(schema: SchemaNode, utils: Record<string, unknown>, state = {}) {
  const resolver = antdResolver({ Form, Input, Select, Button });
  const runtime = createMockRuntime(state);
  const getContext = runtime.getContext;
  runtime.getContext = (extra) => ({ ...getContext(extra), utils });
  const node = compileSchema(schema, resolver);
  if (Array.isArray(node)) throw new Error('Expected a single form node');
  return render(
    createElement(
      ShenbiContext,
      { value: { runtime, resolver, mode: 'runtime' } },
      createElement(NodeRenderer, { node }),
    ),
  );
}

function renderRequiredForm(rules: FormRule[]) {
  const onFinish = vi.fn();
  const onFinishFailed = vi.fn();
  const schema: SchemaNode = {
    component: 'Form',
    props: { onFinish: '{{ utils.onFinish }}', onFinishFailed: '{{ utils.onFinishFailed }}' },
    children: [
      {
        component: 'Form.Item',
        props: { name: 'name', label: 'Name', required: true, rules: '{{ state.rules }}' },
        children: [{ component: 'Input', props: { 'aria-label': 'Name' } }],
      },
      { component: 'Button', props: { htmlType: 'submit' }, children: 'Save' },
    ],
  };
  renderForm(schema, { onFinish, onFinishFailed }, { rules });
  return { onFinish, onFinishFailed };
}

it('reports a cleared Select as null while omitting the untouched field from changed values', () => {
  const onValuesChange = vi.fn();
  const { container } = renderForm(
    {
      component: 'Form',
      props: {
        initialValues: { assignee: 'A', other: 'previous' },
        onValuesChange: '{{ utils.onValuesChange }}',
      },
      children: [
        {
          component: 'Form.Item',
          props: {
            name: 'assignee',
            normalize: {
              type: 'JSFunction',
              params: ['value'],
              body: 'return value === undefined ? null : value;',
            },
          },
          children: [
            { component: 'Select', props: { allowClear: true, options: [{ value: 'A' }] } },
          ],
        },
        { component: 'Form.Item', props: { name: 'other' }, children: [{ component: 'Input' }] },
      ],
    },
    { onValuesChange },
  );
  expect(onValuesChange).not.toHaveBeenCalled();
  fireEvent.mouseDown(container.querySelector('.ant-select-clear')!);
  expect(onValuesChange).toHaveBeenCalledTimes(1);
  const [changed, all] = onValuesChange.mock.calls[0]!;
  expect(changed).toStrictEqual({ assignee: null });
  expect(all).toStrictEqual({ assignee: null, other: 'previous' });
});

describe('runtime Form.Item required validation', () => {
  it.each([
    ['a pattern rule', [{ pattern: /^[a-z]+$/, message: 'Use letters' }]],
    ['an empty rules array', []],
  ] as const)('blocks an empty submit with %s and accepts a valid value', async (_, rules) => {
    const sourceRules = [...rules];
    const { onFinish, onFinishFailed } = renderRequiredForm(sourceRules);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(onFinish.mock.calls.length + onFinishFailed.mock.calls.length).toBe(1),
    );
    expect(onFinish).not.toHaveBeenCalled();
    expect(onFinishFailed).toHaveBeenCalledTimes(1);
    expect(onFinishFailed.mock.calls[0]![0].errorFields[0].name).toEqual(['name']);

    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'valid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onFinish).toHaveBeenCalledWith({ name: 'valid' }));
    expect(sourceRules).toEqual(rules);
  });

  it('retains the existing pattern validation after adding basic required validation', async () => {
    const { onFinish, onFinishFailed } = renderRequiredForm([
      { pattern: /^[a-z]+$/, message: 'Use letters' },
    ]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onFinishFailed).toHaveBeenCalledTimes(1));
    expect(onFinish).not.toHaveBeenCalled();
    expect(onFinishFailed.mock.calls[0]![0].errorFields[0].errors).toEqual(['Use letters']);
  });

  it.each([
    ['an explicit required: false rule', [{ required: false }]],
    ['a rule factory', [() => ({ required: false })]],
  ] as const)('preserves %s instead of adding a required rule', async (_, rules) => {
    const { onFinish, onFinishFailed } = renderRequiredForm([...rules]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
    expect(onFinishFailed).not.toHaveBeenCalled();
  });

  it('retains an explicit required message without adding another required rule', async () => {
    const { onFinish, onFinishFailed } = renderRequiredForm([
      { required: true, message: 'Enter the name' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onFinishFailed).toHaveBeenCalledTimes(1));
    expect(onFinish).not.toHaveBeenCalled();
    expect(onFinishFailed.mock.calls[0]![0].errorFields[0].errors).toEqual(['Enter the name']);
  });
});
