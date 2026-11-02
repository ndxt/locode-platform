import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { i18n } from '@shenbi/i18n';
import { MarkdownDocumentEditor } from './MarkdownDocumentEditor';
import {
  createMarkdownViewPreferences,
  type MarkdownViewMode,
  type MarkdownViewPreferences,
} from '../persistence/markdown-view-preferences';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function modeButton(mode: MarkdownViewMode) {
  return screen.getByRole('button', {
    name: i18n.t(`shellChrome.markdown.${mode}`, { ns: 'editorUi' }),
  });
}

function preferences(): MarkdownViewPreferences {
  const records = new Map<string, unknown>();
  return createMarkdownViewPreferences(
    {
      getJSON: async <T,>(_namespace: string, key: string) => records.get(key) as T | undefined,
      setJSON: async (_namespace, key, value) => void records.set(key, value),
      remove: async (_namespace, key) => void records.delete(key),
    },
    { applicationId: 'app', topUnit: 'tenant', userCode: 'user' },
  );
}

it('starts in source mode without a preview', () => {
  render(<MarkdownDocumentEditor content="# First open" />);
  expect(modeButton('source')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('textbox')).toHaveValue('# First open');
  expect(screen.queryByTestId('markdown-preview')).not.toBeInTheDocument();
});

it('remembers each document independently across switches and reopen, even after renaming', async () => {
  const viewPreferences = preferences();
  const open = vi.spyOn(viewPreferences, 'openDocument');
  const view = render(
    <MarkdownDocumentEditor documentId="plan" fileName="Plan" viewPreferences={viewPreferences} />,
  );
  await waitFor(() => expect(open).toHaveBeenCalledWith('plan'));
  fireEvent.click(modeButton('preview'));
  await viewPreferences.pruneExpired();
  view.rerender(
    <MarkdownDocumentEditor documentId="requirement" viewPreferences={viewPreferences} />,
  );
  await waitFor(() => expect(modeButton('source')).toHaveAttribute('aria-pressed', 'true'));
  fireEvent.click(modeButton('split'));
  await viewPreferences.pruneExpired();
  view.rerender(
    <MarkdownDocumentEditor
      documentId="plan"
      fileName="Renamed Plan"
      viewPreferences={viewPreferences}
    />,
  );
  await waitFor(() => expect(modeButton('preview')).toHaveAttribute('aria-pressed', 'true'));
  view.unmount();
  render(<MarkdownDocumentEditor documentId="requirement" viewPreferences={viewPreferences} />);
  await waitFor(() => expect(modeButton('split')).toHaveAttribute('aria-pressed', 'true'));
});

it('does not overwrite an immediate mode choice with a late preference read', async () => {
  let resolve!: (mode: MarkdownViewMode) => void;
  const viewPreferences: MarkdownViewPreferences = {
    openDocument: () => new Promise((done) => (resolve = done)),
    setMode: vi.fn().mockResolvedValue(undefined),
    pruneExpired: vi.fn(),
  };
  render(<MarkdownDocumentEditor documentId="plan" viewPreferences={viewPreferences} />);
  fireEvent.click(modeButton('split'));
  await act(async () => resolve('preview'));
  expect(modeButton('split')).toHaveAttribute('aria-pressed', 'true');
  expect(viewPreferences.setMode).toHaveBeenCalledExactlyOnceWith('plan', 'split');
});

it('ignores a previous document read after switching documents', async () => {
  let resolve!: (mode: MarkdownViewMode) => void;
  const viewPreferences: MarkdownViewPreferences = {
    openDocument: vi.fn((id) =>
      id === 'a' ? new Promise((done) => (resolve = done)) : Promise.resolve('split'),
    ),
    setMode: vi.fn(),
    pruneExpired: vi.fn(),
  };
  const view = render(<MarkdownDocumentEditor documentId="a" viewPreferences={viewPreferences} />);
  view.rerender(<MarkdownDocumentEditor documentId="b" viewPreferences={viewPreferences} />);
  await waitFor(() => expect(modeButton('split')).toHaveAttribute('aria-pressed', 'true'));
  await act(async () => resolve('preview'));
  expect(modeButton('split')).toHaveAttribute('aria-pressed', 'true');
});

it('keeps the active document fresh without reloading on content echoes and stops on close', async () => {
  vi.useFakeTimers();
  const viewPreferences: MarkdownViewPreferences = {
    openDocument: vi.fn().mockResolvedValue('preview'),
    setMode: vi.fn(),
    pruneExpired: vi.fn(),
  };
  const view = render(
    <MarkdownDocumentEditor
      documentId="plan"
      content="# First"
      viewPreferences={viewPreferences}
    />,
  );
  await act(async () => {});
  view.rerender(
    <MarkdownDocumentEditor
      documentId="plan"
      content="# Update"
      viewPreferences={viewPreferences}
    />,
  );
  expect(viewPreferences.openDocument).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTime(60 * 60 * 1000));
  expect(viewPreferences.openDocument).toHaveBeenCalledTimes(2);
  view.unmount();
  await act(async () => vi.advanceTimersByTime(60 * 60 * 1000));
  expect(viewPreferences.openDocument).toHaveBeenCalledTimes(2);
});

it('remains editable and allows mode changes when local preference storage fails', async () => {
  const viewPreferences: MarkdownViewPreferences = {
    openDocument: vi.fn().mockRejectedValue(new Error('unavailable')),
    setMode: vi.fn().mockRejectedValue(new Error('quota')),
    pruneExpired: vi.fn(),
  };
  render(<MarkdownDocumentEditor documentId="plan" viewPreferences={viewPreferences} />);
  fireEvent.click(modeButton('split'));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Still editable' } });
  await act(async () => {});
  expect(modeButton('split')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('textbox')).toHaveValue('Still editable');
});

function host() {
  let handlers!: { get: () => string; replace: (content: string) => void };
  let undo!: () => void;
  let redo!: () => void;
  let save!: () => void | Promise<void>;
  const replaceDocument = vi.fn();
  const document = {
    replaceDocument,
    markDirty: vi.fn(),
    reportUndoRedoState: vi.fn(),
    onSaveRequest: (callback: typeof save) => {
      save = callback;
      return () => {};
    },
    onUndoRequest: (callback: () => void) => {
      undo = callback;
      return () => {};
    },
    onRedoRequest: (callback: () => void) => {
      redo = callback;
      return () => {};
    },
    registerWorkingDocumentHandlers: (value: typeof handlers) => {
      handlers = value;
      return () => {};
    },
  } as unknown as CanvasRendererDocumentContext;
  return {
    document,
    replaceDocument,
    get: () => handlers.get(),
    replace: (value: string) => handlers.replace(value),
    undo: () => undo(),
    redo: () => redo(),
    save: () => save(),
  };
}

it('keeps Markdown dirty and its saved baseline when persistence fails after the flush', async () => {
  const provider = new RendererDocumentProvider({ fileId: 'plan', docType: 'plan' });
  render(<MarkdownDocumentEditor content="saved" document={provider} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'unsaved' } });
  await act(async () => {
    const persist = async () => {
      await provider.save();
      throw new Error('write failed');
    };
    await expect(persist()).rejects.toThrow('write failed');
  });
  expect(provider.getWorkingDocument()).toBe('unsaved');
  expect(provider.getState().isDirty).toBe(true);
  act(() => provider.undo());
  expect(provider.getWorkingDocument()).toBe('saved');
  expect(provider.getState().isDirty).toBe(false);
  act(() => provider.redo());
  expect(provider.getWorkingDocument()).toBe('unsaved');
  expect(provider.getState().isDirty).toBe(true);
});

it('acknowledges only the Markdown that was persisted and preserves input made during the save', async () => {
  const provider = new RendererDocumentProvider({ fileId: 'requirement', docType: 'requirement' });
  render(<MarkdownDocumentEditor content="saved" document={provider} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'submitted' } });
  await act(async () => provider.save());
  expect(provider.getState().isDirty).toBe(true);
  act(() => provider.notifySaved('submitted'));
  expect(provider.getState().isDirty).toBe(false);

  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'next submitted' } });
  await act(async () => provider.save());
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'newer local input' } });
  act(() => provider.notifySaved('next submitted'));
  expect(provider.getWorkingDocument()).toBe('newer local input');
  expect(provider.getState().isDirty).toBe(true);
  act(() => provider.undo());
  expect(provider.getWorkingDocument()).toBe('next submitted');
  expect(provider.getState().isDirty).toBe(false);
});

it('stays clean when an external save receipt arrives before the chosen server text is rendered', () => {
  const provider = new RendererDocumentProvider({ fileId: 'plan', docType: 'plan' });
  const view = render(<MarkdownDocumentEditor content="saved" document={provider} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'local draft' } });
  view.rerender(<MarkdownDocumentEditor content="local draft" isDirty document={provider} />);

  act(() => {
    provider.replaceDocument('chosen server');
    provider.notifySaved('chosen server');
  });
  expect(provider.getState().isDirty).toBe(false);
  view.rerender(<MarkdownDocumentEditor content="chosen server" document={provider} />);
  expect(provider.getWorkingDocument()).toBe('chosen server');
  expect(provider.getState().isDirty).toBe(false);
});

it.each(['requirement', 'plan'])(
  'keeps the %s working text when dirty status arrives before the content echo',
  (docType) => {
    const h = host();
    const view = render(
      <MarkdownDocumentEditor documentId={docType} content="# saved" document={h.document} />,
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '# local edit' } });
    h.replaceDocument.mockClear();

    view.rerender(
      <MarkdownDocumentEditor
        documentId={docType}
        content="# saved"
        isDirty
        document={h.document}
      />,
    );
    expect(screen.getByRole('textbox')).toHaveValue('# local edit');
    expect(h.get()).toBe('# local edit');
    expect(h.replaceDocument).not.toHaveBeenCalled();

    view.rerender(
      <MarkdownDocumentEditor
        documentId={docType}
        content="# local edit"
        isDirty
        document={h.document}
      />,
    );
    act(() => h.undo());
    expect(h.get()).toBe('# saved');
    act(() => h.redo());
    expect(h.get()).toBe('# local edit');
  },
);

it('adopts chosen server Markdown and saves subsequent edits without replaying the old draft', () => {
  const h = host();
  const view = render(<MarkdownDocumentEditor content="# saved" document={h.document} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '# local edit' } });
  view.rerender(<MarkdownDocumentEditor content="# local edit" isDirty document={h.document} />);
  view.rerender(<MarkdownDocumentEditor content="# chosen server" document={h.document} />);
  expect(h.get()).toBe('# chosen server');
  act(() => h.undo());
  expect(h.get()).toBe('# chosen server');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '# next edit' } });
  act(() => h.save());
  expect(h.get()).toBe('# next edit');
  expect(h.replaceDocument).toHaveBeenLastCalledWith('# next edit');
});

it('reads unsaved Markdown and imports empty text as an undoable edit without losing history on host echo', () => {
  const h = host();
  const view = render(<MarkdownDocumentEditor content="# original\n" document={h.document} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '# unsaved\n' } });
  expect(h.get()).toBe('# unsaved\n');
  act(() => h.replace(''));
  expect(h.get()).toBe('');
  view.rerender(<MarkdownDocumentEditor content="" isDirty document={h.document} />);
  act(() => h.undo());
  expect(h.get()).toBe('# unsaved\n');
  act(() => h.redo());
  expect(h.get()).toBe('');
  expect(h.replaceDocument).toHaveBeenLastCalledWith('');
  act(() => h.replace('# imported\r\n'));
  expect(h.get()).toBe('# imported\r\n');
});

it('rejects version replacement while read-only and treats JSON-shaped Markdown as text', () => {
  const h = host();
  render(
    <MarkdownDocumentEditor
      content={'{"body":"Markdown text"}'}
      document={h.document}
      readOnlyReason="只读"
    />,
  );
  expect(h.get()).toBe('{"body":"Markdown text"}');
  expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
  expect(() => h.replace('new')).toThrow('只读');
});
