import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { changeLanguage, i18n } from '@shenbi/i18n';
import {
  APPLICATIONS_LOCALE_KEY,
  bootstrapApplicationsLocale,
  selectApplicationsLocale,
} from './locale';
import { AgentReceiptData } from './runtime/agent/AgentReceiptData';

beforeEach(async () => {
  localStorage.clear();
  await changeLanguage('zh-CN');
});

afterEach(async () => {
  cleanup();
  localStorage.clear();
  await changeLanguage('zh-CN');
});

it('restores the application language without changing stored authentication data', async () => {
  localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'preserved-token' }));
  await selectApplicationsLocale('en-US');
  await changeLanguage('zh-CN');
  await bootstrapApplicationsLocale();
  expect(i18n.language).toBe('en-US');
  expect(localStorage.getItem(APPLICATIONS_LOCALE_KEY)).toBe('en-US');
  expect(JSON.parse(localStorage.getItem('locode2_store')!)).toEqual({
    accessToken: 'preserved-token',
  });
});

it('uses Chinese when the saved application language is unsupported', async () => {
  localStorage.setItem(APPLICATIONS_LOCALE_KEY, 'invalid');
  await changeLanguage('en-US');
  await bootstrapApplicationsLocale();
  expect(i18n.language).toBe('zh-CN');
});

it('updates visible receipt text and accessibility labels while preserving native results', async () => {
  render(
    <AgentReceiptData
      value={[{ message: '后端原始消息', source: 'source English', value: null }]}
    />,
  );
  expect(screen.getByRole('list', { name: '逐项返回结果' })).toBeInTheDocument();
  await act(() => changeLanguage('en-US'));
  expect(screen.getByRole('list', { name: 'Individual returned items' })).toBeInTheDocument();
  expect(screen.getByText('1 returned items')).toBeInTheDocument();
  expect(screen.getByText('后端原始消息')).toBeInTheDocument();
  expect(screen.getByText('source English')).toBeInTheDocument();
  expect(screen.getByText('Null')).toBeInTheDocument();
});
