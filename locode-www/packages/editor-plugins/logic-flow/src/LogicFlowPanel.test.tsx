import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ACTION_CONTRACTS, type Action, type PageSchema } from '@shenbi/schema';
import { buildActionFlowList, getActionSummary, LogicOverlay } from './LogicFlowPanel';

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

describe('logic flow locale and data boundaries', () => {
  it('translates lifecycle descriptions and summary wrappers while retaining user content', async () => {
    const action = { type: 'copy', text: '用户原文 source English' } as Action;
    const schema = { lifecycle: { onLoad: [] } } as unknown as PageSchema;
    const original = JSON.stringify({ action, schema });
    await changeLanguage('en-US');
    expect(buildActionFlowList(schema)[0]?.name).toBe('onLoad');
    expect(buildActionFlowList(schema)[0]?.extra).toBe('Page loaded');
    expect(getActionSummary(action)).toBe('Copy: 用户原文 source English');
    await changeLanguage('zh-CN');
    expect(getActionSummary(action)).toBe('复制: 用户原文 source English');
    expect(JSON.stringify({ action, schema })).toBe(original);
  });

  it('updates an open picker without changing the draft or emitting schema patches', async () => {
    const schema = { methods: { authoredMethod: { body: [] } } } as unknown as PageSchema;
    const patch = vi.fn();
    render(
      <LogicOverlay
        schema={schema}
        selectedId="method:authoredMethod"
        onPatchSchema={patch}
        onClose={() => {}}
      />,
    );
    fireEvent.click(screen.getByTitle('插入 Action'));
    const query = screen.getByPlaceholderText('搜索 Action...');
    fireEvent.change(query, { target: { value: 'copy' } });
    await act(() => changeLanguage('en-US'));
    expect(screen.getByPlaceholderText('Search Actions...')).toHaveProperty('value', 'copy');
    const englishCopy = ACTION_CONTRACTS.copy!.displayNameEn;
    expect(screen.getByText(englishCopy)).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(englishCopy));
    expect(patch.mock.calls[0]?.[0].methods.authoredMethod.body).toEqual([
      ACTION_CONTRACTS.copy!.defaultTemplate,
    ]);
  });

  it('retains JSON drafts and translates an already visible local validation error', async () => {
    const schema = { methods: { authoredMethod: { body: [] } } } as unknown as PageSchema;
    const patch = vi.fn();
    render(
      <LogicOverlay
        schema={schema}
        selectedId="method:authoredMethod"
        onPatchSchema={patch}
        onClose={() => {}}
      />,
    );
    fireEvent.click(screen.getByText('JSON'));
    const editor = screen.getByRole('textbox');
    fireEvent.change(editor, { target: { value: '{"用户字段":"raw source"}' } });
    fireEvent.click(screen.getByText('保存修改'));
    expect(screen.getByText('ActionChain 必须是数组')).toBeTruthy();
    await act(() => changeLanguage('en-US'));
    expect(screen.getByText('ActionChain must be an array')).toBeTruthy();
    expect(editor).toHaveProperty('value', '{"用户字段":"raw source"}');
    expect(patch).not.toHaveBeenCalled();
  });
});
