import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useBottomPanel } from './useBottomPanel';
import type { BottomPanelTabContribution } from '@shenbi/editor-plugin-api';
const tab: BottomPanelTabContribution = {
  id: 'fields',
  label: '字段',
  fileTypes: ['ontology'],
  render: () => null,
  onDeactivate: vi.fn(),
};
describe('host bottom panel lifecycle', () => {
  it('opens requested tabs, restores per-file choices, and discards closed file/workspace state', () => {
    const show = vi.fn();
    const props = {
      workspaceId: 'w',
      openFileIds: ['a', 'b'],
      context: { file: { id: 'a', type: 'ontology' } },
      contributions: [tab],
      visible: true,
      show,
    };
    const { result, rerender } = renderHook((p) => useBottomPanel(p), { initialProps: props });
    act(() => result.current.request('fields'));
    expect(show).toHaveBeenCalledOnce();
    expect(result.current.activeTab).toBe('fields');
    rerender({ ...props, context: { file: { id: 'b', type: 'api' } } });
    expect(result.current.activeTab).toBe('debug');
    expect(result.current.tabs).toEqual([]);
    rerender(props);
    expect(result.current.activeTab).toBe('fields');
    rerender({ ...props, visible: false });
    expect(tab.onDeactivate).toHaveBeenCalled();
    rerender({ ...props, openFileIds: ['b'] });
    rerender(props);
    expect(result.current.activeTab).toBe('problems');
    act(() => result.current.select('fields'));
    rerender({ ...props, workspaceId: 'other' });
    expect(result.current.activeTab).toBe('problems');
  });
  it('keeps request identity stable when a contribution only changes its live badge', () => {
    let notify = () => {};
    const contribution = {
      ...tab,
      subscribe: (listener: () => void) => {
        notify = listener;
        return () => {};
      },
    };
    const { result } = renderHook(() =>
      useBottomPanel({
        workspaceId: 'w',
        openFileIds: [],
        context: {},
        contributions: [contribution],
        visible: true,
        show: stableShow,
      }),
    );
    const request = result.current.request;
    act(() => notify());
    expect(result.current.request).toBe(request);
  });
  it.each(['page', 'mobile', 'react-page', 'api'])(
    'does not open or restore Problems for %s files',
    (type) => {
      const show = vi.fn();
      const props = {
        workspaceId: 'w',
        openFileIds: ['a'],
        context: { file: { id: 'a', type: 'flow' } },
        contributions: [],
        visible: true,
        show,
      };
      const { result, rerender } = renderHook((p) => useBottomPanel(p), { initialProps: props });
      act(() => result.current.select('problems'));
      rerender({ ...props, context: { file: { id: 'a', type } } });
      expect(result.current.activeTab).toBe('debug');
      act(() => result.current.request('problems'));
      expect(show).not.toHaveBeenCalled();
      act(() => result.current.select('output'));
      act(() => result.current.select('problems'));
      expect(result.current.activeTab).toBe('debug');
    },
  );
});
const stableShow = () => {};
