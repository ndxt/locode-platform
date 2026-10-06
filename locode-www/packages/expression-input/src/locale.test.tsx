// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import { ExpressionInput } from './ExpressionInput';
import { MethodBindInput } from './MethodBindInput';
import { VariableSelectInput } from './VariableSelectInput';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function mount(element: React.ReactElement) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(element);
  });
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container?.remove();
  root = undefined;
  await i18n.changeLanguage('zh-CN');
});

it('retains the actual Lexical editor and reference DOM without emitting changes on locale updates', async () => {
  await i18n.changeLanguage('zh-CN');
  const value = '客户正文 {{ state.customerId }}';
  const onChange = vi.fn();
  await mount(<ExpressionInput value={value} onChange={onChange} />);
  const editable = container!.querySelector('[contenteditable]')!;
  const reference = container!.querySelector('[data-expression-path]')!;
  expect(editable.getAttribute('aria-placeholder')).toContain('输入值');
  expect(reference.getAttribute('data-expression-path')).toBe('state.customerId');
  const text = editable.textContent;
  const count = onChange.mock.calls.length;
  await act(async () => {
    await i18n.changeLanguage('en-US');
  });
  expect(container!.querySelector('[contenteditable]')).toBe(editable);
  expect(container!.querySelector('[data-expression-path]')).toBe(reference);
  expect(editable.getAttribute('aria-placeholder')).toContain('Enter a value');
  expect(editable.textContent).toBe(text);
  expect(onChange).toHaveBeenCalledTimes(count);
  await act(async () => {
    await i18n.changeLanguage('zh-CN');
  });
  expect(container!.querySelector('[contenteditable]')).toBe(editable);
  expect(editable.getAttribute('aria-placeholder')).toContain('输入值');
  expect(onChange).toHaveBeenCalledTimes(count);
});

it('localizes method defaults and removal labels while retaining caller labels and stored references', async () => {
  await i18n.changeLanguage('zh-CN');
  const onChange = vi.fn();
  await mount(
    <>
      <MethodBindInput value="" methods={['客户保存']} onChange={onChange} />
      <VariableSelectInput
        mode="multiple"
        value={['state.客户编号']}
        onChange={onChange}
        externalOptions={[{ path: 'state.客户编号', label: '客户编号', category: 'state' }]}
      />
    </>,
  );
  const methodInput = container!.querySelector('input')!;
  const remove = container!.querySelector('[aria-label="移除 state.客户编号"]')!;
  expect(methodInput.placeholder).toBe('绑定方法...');
  expect(remove).not.toBeNull();
  await act(async () => {
    await i18n.changeLanguage('en-US');
  });
  expect(methodInput.placeholder).toBe('Bind a method...');
  expect(container!.querySelector('[aria-label="Remove state.客户编号"]')).toBe(remove);
  expect(container!.textContent).toContain('state.客户编号');
  expect(onChange).not.toHaveBeenCalled();
});
