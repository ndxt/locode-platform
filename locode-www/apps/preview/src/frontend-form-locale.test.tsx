import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Form, Input, type FormInstance } from 'antd';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { i18n, useCurrentLocale, useLocaleFormErrors } from '@shenbi/i18n';

beforeAll(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

it('refreshes existing local form errors while preserving values and touched state', async () => {
  await i18n.changeLanguage('zh-CN');
  const submit = vi.fn();
  let localForm: FormInstance;
  function LocalForm() {
    const locale = useCurrentLocale();
    const [form] = Form.useForm();
    localForm = form;
    useLocaleFormErrors(form);
    return (
      <Form form={form} onFinish={submit}>
        <Form.Item
          name="name"
          rules={[
            { min: 3, message: locale === 'zh-CN' ? '至少三个字符' : 'At least three characters' },
          ]}
        >
          <Input aria-label="name" />
        </Form.Item>
        <button type="submit">Submit</button>
      </Form>
    );
  }
  render(<LocalForm />);
  const input = screen.getByRole('textbox', { name: 'name' });
  fireEvent.change(input, { target: { value: '草' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  await screen.findByText('至少三个字符');
  expect(localForm!.isFieldTouched('name')).toBe(true);
  await act(async () => {
    await i18n.changeLanguage('en-US');
  });
  await screen.findByText('At least three characters');
  expect(screen.getByRole('textbox', { name: 'name' })).toBe(input);
  expect(input).toHaveValue('草');
  expect(localForm!.isFieldTouched('name')).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  await act(async () => {
    await i18n.changeLanguage('zh-CN');
  });
  await waitFor(() => expect(screen.getByText('至少三个字符')).toBeInTheDocument());
  expect(localForm!.isFieldTouched('name')).toBe(true);
  expect(submit).not.toHaveBeenCalled();
});
