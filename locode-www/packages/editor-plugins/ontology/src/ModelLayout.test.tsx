import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ModelGraph } from './ModelGraph';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';

const model = { objects: [{ id: 'a', displayName: '对象A', properties: [] }], links: [] };
describe('workspace layout persistence', () => {
  it('restores and saves coordinates by semantic ID without modifying the model', async () => {
    const onChange = vi.fn();
    const storage = {
      getJSON: vi.fn().mockResolvedValue({ a: { x: 42, y: 63 } }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn(),
    } as PluginPersistenceService;
    render(
      <ModelGraph
        value={model}
        onChange={onChange}
        readOnly
        persistence={storage}
        layoutKey="scope/file"
        onEdit={() => {}}
      />,
    );
    await screen.findByText('已恢复本机布局');
    fireEvent.click(screen.getByText('保存本机布局'));
    await screen.findByText('本机布局已保存，不改变模型正文');
    expect(storage.setJSON).toHaveBeenCalledWith('ontology-layout', 'scope/file', {
      a: { x: 42, y: 63 },
    });
    expect(onChange).not.toHaveBeenCalled();
  });
  it('ignores late layout responses from a previous scope', async () => {
    let resolveOld!: (value: unknown) => void;
    const storage = {
      getJSON: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveOld = resolve;
            }),
        )
        .mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn(),
    } as PluginPersistenceService;
    const view = render(
      <ModelGraph
        value={model}
        onChange={vi.fn()}
        readOnly={false}
        persistence={storage}
        layoutKey="old"
        onEdit={() => {}}
      />,
    );
    view.rerender(
      <ModelGraph
        value={model}
        onChange={vi.fn()}
        readOnly={false}
        persistence={storage}
        layoutKey="new"
        onEdit={() => {}}
      />,
    );
    await act(async () => resolveOld({ a: { x: 999, y: 999 } }));
    fireEvent.click(screen.getByText('保存本机布局'));
    await waitFor(() =>
      expect(storage.setJSON).toHaveBeenCalledWith('ontology-layout', 'new', { a: { x: 0, y: 0 } }),
    );
  });
  it('reports storage failure without blocking model editing', async () => {
    const storage = {
      getJSON: vi.fn().mockRejectedValue(new Error('unavailable')),
      setJSON: vi.fn().mockRejectedValue(new Error('full')),
      remove: vi.fn(),
    } as PluginPersistenceService;
    render(
      <ModelGraph
        value={model}
        onChange={vi.fn()}
        readOnly={false}
        persistence={storage}
        layoutKey="file"
        onEdit={() => {}}
      />,
    );
    await screen.findByText('布局读取失败，可继续使用默认布局');
    fireEvent.click(screen.getByText('保存本机布局'));
    await screen.findByText('布局保存失败，请重试');
    expect(screen.getByText('保存本机布局').hasAttribute('disabled')).toBe(false);
  });
});
