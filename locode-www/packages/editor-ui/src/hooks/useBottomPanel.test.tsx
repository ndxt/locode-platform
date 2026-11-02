import { act, renderHook } from '@testing-library/react';
import type {
  BottomPanelTabContribution,
  BottomPanelTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { describe, expect, it, vi } from 'vitest';
import { useBottomPanel } from './useBottomPanel';

const fields: BottomPanelTabContribution = {
  id: 'ontology-fields',
  label: '字段',
  docTypes: ['ontology'],
  render: () => null,
};
const versions: BottomPanelTabContribution = {
  id: 'file-version',
  label: '版本管理',
  render: () => null,
};
const stableShow = () => {};

describe('host bottom panel lifecycle', () => {
  it('shows only project resources on task pages and restores the file selection on return', () => {
    const show = vi.fn();
    const onDeactivate = vi.fn();
    const fileVersions = { ...versions, onDeactivate };
    const fileContext: BottomPanelTabRenderContext = { file: { id: 'a', type: 'ontology' } };
    const { result, rerender } = renderHook(
      ({ context }: { context: BottomPanelTabRenderContext }) =>
        useBottomPanel({
          workspaceId: 'w',
          openFileIds: ['a'],
          context,
          contributions: [fields, fileVersions],
          visible: true,
          show,
        }),
      { initialProps: { context: fileContext } },
    );
    act(() => result.current.select('file-version'));
    rerender({ context: {} });
    expect(onDeactivate).toHaveBeenCalledWith(fileContext);
    expect(result.current.activeTab).toBe('resources');
    expect(result.current.tabs).toEqual([]);
    act(() => {
      result.current.request('file-version');
      result.current.request('ontology-fields');
      result.current.request('problems');
      result.current.request('debug');
    });
    expect(result.current.activeTab).toBe('resources');
    expect(show).not.toHaveBeenCalled();
    act(() => result.current.request('resources'));
    expect(show).toHaveBeenCalledOnce();
    rerender({ context: fileContext });
    expect(result.current.activeTab).toBe('file-version');
    expect(result.current.tabs).toEqual([fields, fileVersions]);
  });

  it('opens requested tabs, restores per-file choices, and discards closed file/workspace state', () => {
    const show = vi.fn();
    const onDeactivate = vi.fn();
    const contribution = { ...fields, onDeactivate };
    const props = {
      workspaceId: 'w',
      openFileIds: ['a', 'b'],
      context: { file: { id: 'a', type: 'ontology' } },
      contributions: [contribution],
      visible: true,
      show,
    };
    const { result, rerender } = renderHook((p) => useBottomPanel(p), { initialProps: props });
    act(() => result.current.request('ontology-fields'));
    expect(show).toHaveBeenCalledOnce();
    expect(result.current.activeTab).toBe('ontology-fields');
    rerender({ ...props, context: { file: { id: 'b', type: 'api' } } });
    expect(result.current.activeTab).toBe('problems');
    expect(result.current.tabs).toEqual([]);
    expect(onDeactivate).toHaveBeenCalledWith(props.context);
    rerender(props);
    expect(result.current.activeTab).toBe('ontology-fields');
    onDeactivate.mockClear();
    rerender({ ...props, visible: false });
    expect(onDeactivate).toHaveBeenCalledWith(props.context);
    rerender({ ...props, openFileIds: ['b'] });
    rerender(props);
    expect(result.current.activeTab).toBe('ontology-fields');
    act(() => result.current.select('ontology-fields'));
    rerender({ ...props, workspaceId: 'other' });
    expect(result.current.activeTab).toBe('ontology-fields');
  });

  it('keeps request identity stable and respects contribution visibility when badges change', () => {
    let notify = () => {};
    let available = true;
    const show = vi.fn();
    const onDeactivate = vi.fn();
    const contribution = {
      ...fields,
      onDeactivate,
      shouldRender: () => available,
      subscribe: (listener: () => void) => {
        notify = listener;
        return () => {};
      },
    };
    const { result } = renderHook(() =>
      useBottomPanel({
        workspaceId: 'w',
        openFileIds: ['a'],
        context: { file: { id: 'a', type: 'ontology' } },
        contributions: [contribution],
        visible: true,
        show,
      }),
    );
    const request = result.current.request;
    act(() => request('ontology-fields'));
    available = false;
    act(() => notify());
    expect(result.current.request).toBe(request);
    expect(result.current.activeTab).toBe('resources');
    expect(result.current.tabs).toEqual([]);
    expect(onDeactivate).toHaveBeenCalled();
    act(() => request('ontology-fields'));
    expect(show).toHaveBeenCalledOnce();
    expect(result.current.activeTab).toBe('resources');
  });

  it.each(['page', 'mobile', 'react-page', 'api', 'flow'])(
    'allows Problems requests for %s files independently of diagnostic presentation',
    (type) => {
      const show = vi.fn();
      const { result } = renderHook(() =>
        useBottomPanel({
          workspaceId: 'w',
          openFileIds: ['a'],
          context: { file: { id: 'a', type } },
          contributions: [],
          visible: false,
          show,
        }),
      );
      expect(result.current.activeTab).toBe('problems');
      act(() => result.current.select('resources'));
      act(() => result.current.request('problems'));
      expect(result.current.activeTab).toBe('problems');
      expect(show).toHaveBeenCalledOnce();
    },
  );

  it.each(['requirement', 'plan', 'document', 'requirement'])(
    'limits %s files to permanent tabs and ignores hidden debug/log requests',
    (type) => {
      const show = vi.fn();
      const { result } = renderHook(() =>
        useBottomPanel({
          workspaceId: 'w',
          openFileIds: ['a'],
          context: { file: { id: 'a', type } },
          contributions: [fields, versions],
          visible: false,
          show,
        }),
      );
      expect(result.current.activeTab).toBe('resources');
      expect(result.current.tabs).toEqual([versions]);
      act(() => {
        result.current.request('problems');
        result.current.request('debug');
        result.current.request('output');
        result.current.request('ontology-fields');
      });
      expect(show).not.toHaveBeenCalled();
      expect(result.current.activeTab).toBe('resources');
      act(() => result.current.request('file-version'));
      expect(result.current.activeTab).toBe('file-version');
      expect(show).toHaveBeenCalledOnce();
    },
  );

  it.each(['page', 'mobile', 'react-page', 'flow'])(
    'ignores Logs and Status requests when %s does not expose that tab',
    (type) => {
      const show = vi.fn();
      const { result } = renderHook(() =>
        useBottomPanel({
          workspaceId: 'w',
          openFileIds: ['a'],
          context: { file: { id: 'a', type } },
          contributions: [],
          visible: false,
          show,
        }),
      );
      act(() => result.current.request('output'));
      expect(show).not.toHaveBeenCalled();
      expect(result.current.activeTab).toBe('problems');
    },
  );

  it.each(['flow'])('ignores Debug requests when %s does not expose that tab', (type) => {
    const show = vi.fn();
    const { result } = renderHook(() =>
      useBottomPanel({
        workspaceId: 'w',
        openFileIds: ['a'],
        context: { file: { id: 'a', type } },
        contributions: [],
        visible: false,
        show,
      }),
    );
    act(() => result.current.request('debug'));
    expect(show).not.toHaveBeenCalled();
    expect(result.current.activeTab).toBe('problems');
  });

  it('falls back from stale per-file selections when the file type changes', () => {
    const props = {
      workspaceId: 'w',
      openFileIds: ['a'],
      context: { file: { id: 'a', type: 'api' } },
      contributions: [versions],
      visible: true,
      show: stableShow,
    };
    const { result, rerender } = renderHook((p) => useBottomPanel(p), { initialProps: props });
    act(() => result.current.request('output'));
    expect(result.current.activeTab).toBe('output');
    rerender({ ...props, context: { file: { id: 'a', type: 'page' } } });
    expect(result.current.activeTab).toBe('problems');
    act(() => result.current.select('debug'));
    rerender({ ...props, context: { file: { id: 'a', type: 'flow' } } });
    expect(result.current.activeTab).toBe('problems');
    act(() => result.current.select('problems'));
    rerender({ ...props, context: { file: { id: 'a', type: 'plan' } } });
    expect(result.current.activeTab).toBe('resources');
    act(() => result.current.select('debug'));
    expect(result.current.activeTab).toBe('resources');
  });

  it('keeps ontology design lifecycle independent of content and rejects Problems requests', () => {
    const onDeactivate = vi.fn();
    const contribution: BottomPanelTabContribution = {
      id: 'ontology-fields',
      label: '设计',
      docTypes: ['ontology'],
      render: () => null,
      onDeactivate,
    };
    const props = {
      workspaceId: 'w',
      openFileIds: ['a'],
      context: { file: { id: 'a', type: 'ontology', content: 'first' } },
      contributions: [contribution],
      visible: true,
      show: stableShow,
    };
    const { result, rerender } = renderHook((p) => useBottomPanel(p), { initialProps: props });
    expect(result.current.activeTab).toBe('ontology-fields');
    expect(result.current.tabs).toEqual([contribution]);
    rerender({ ...props, context: { file: { ...props.context.file, content: 'updated' } } });
    expect(onDeactivate).not.toHaveBeenCalled();
    act(() => {
      result.current.request('problems');
      result.current.request('debug');
      result.current.request('output');
    });
    expect(onDeactivate).not.toHaveBeenCalled();
    expect(result.current.activeTab).toBe('ontology-fields');
    act(() => result.current.select('resources'));
    expect(onDeactivate).toHaveBeenCalled();
  });
});
