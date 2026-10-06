// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiUsageStatsView } from './AiUsagePanel';
import { createAiUsageStore } from './ai-usage-store';
import type { AiUsageLogRecord } from './types';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

describe('AI usage statistics page', () => {
  it('shares page filters between statistics and request details without reloading on tab changes', async () => {
    const listLogs = vi.fn(async () => [
      record('openai', 'gpt-a'),
      record('deepseek', 'deepseek-a'),
    ]);
    const store = createAiUsageStore({ listLogs });
    store.setFilters((filters) => ({ ...filters, startDate: '2026-05-01', endDate: '2026-05-31' }));

    await act(async () => root.render(<AiUsageStatsView store={store} />));

    expect(container.querySelector('h2')?.textContent).toBe('AI 使用统计');
    expect(container.querySelectorAll('select')).toHaveLength(4);
    expect(container.querySelector('.ai-usage-page__metric-card strong')?.textContent).toBe('2次');

    const provider = container.querySelector('select')!;
    await act(async () => {
      provider.value = 'deepseek';
      provider.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.querySelector('.ai-usage-page__metric-card strong')?.textContent).toBe('1次');
    await clickTab('details');
    expect(container.querySelector('tbody')?.textContent).toContain('deepseek-a');
    expect(container.querySelector('tbody')?.textContent).not.toContain('gpt-a');
    expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      '请求明细',
    );
    await clickTab('stats');
    expect(provider.value).toBe('deepseek');
    expect(container.querySelector('.ai-usage-page__metric-card strong')?.textContent).toBe('1次');
    expect(listLogs).toHaveBeenCalledTimes(1);
  });

  it('preserves request pagination across tabs and resets it when page filters change', async () => {
    const records = Array.from({ length: 21 }, (_, index) => record('openai', `gpt-${index}`));
    records.push(record('deepseek', 'deepseek-a'));
    const store = createAiUsageStore({ listLogs: async () => records });
    store.setFilters((filters) => ({ ...filters, startDate: '2026-05-01', endDate: '2026-05-31' }));
    await act(async () => root.render(<AiUsageStatsView store={store} />));
    await clickTab('details');
    const nextPage = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === '下一页',
    )!;
    await act(async () => nextPage.click());
    expect(container.querySelector('.ai-usage-page__pagination strong')?.textContent).toBe('2 / 2');
    await clickTab('stats');
    await clickTab('details');
    expect(container.querySelector('.ai-usage-page__pagination strong')?.textContent).toBe('2 / 2');

    const provider = container.querySelector('select')!;
    await act(async () => {
      provider.value = 'deepseek';
      provider.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.querySelector('.ai-usage-page__pagination strong')?.textContent).toBe('1 / 1');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(container.querySelector('tbody')?.textContent).toContain('deepseek-a');
  });
});

async function clickTab(tab: 'stats' | 'details') {
  const button = container.querySelector<HTMLButtonElement>(`#ai-usage-tab-${tab}`)!;
  await act(async () => button.click());
}

function record(provider: string, model: string): AiUsageLogRecord {
  return {
    id: `${provider}-${model}`,
    provider,
    model,
    startedAt: '2026-05-19T08:00:00.000Z',
    durationMs: 1000,
    streamed: true,
    status: 'success',
    inputTokens: 10,
    outputTokens: 20,
    inputCacheTokens: 0,
    totalTokens: 30,
    creditMultiplier: 1,
    credits: 3,
  };
}
