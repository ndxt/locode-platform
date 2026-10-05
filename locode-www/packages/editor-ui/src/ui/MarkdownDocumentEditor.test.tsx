import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { MarkdownDocumentEditor } from './MarkdownDocumentEditor';

afterEach(cleanup);

function host() {
  let handlers!: { get: () => string; replace: (content: string) => void };
  let undo!: () => void;
  let redo!: () => void;
  const replaceDocument = vi.fn();
  const document = {
    replaceDocument,
    markDirty: vi.fn(),
    reportUndoRedoState: vi.fn(),
    onSaveRequest: () => () => {},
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
  };
}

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
