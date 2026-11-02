import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { JsonDocumentEditor, useJsonDocumentSession } from './JsonDocumentEditor';
afterEach(cleanup);

it('flushes JSON without clearing dirty before persistence succeeds', async () => {
  let save!: () => void | Promise<void>;
  const context = {
    replaceDocument: vi.fn(),
    markDirty: vi.fn(),
    markClean: vi.fn(),
    onSaveRequest: (callback: typeof save) => {
      save = callback;
      return () => {};
    },
  } as unknown as CanvasRendererDocumentContext;
  render(<JsonDocumentEditor content={{ name: 'saved' }} document={context} />);
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '{"name":"unsaved"}' },
  });
  await act(async () => {
    const persist = async () => {
      await save();
      throw new Error('write failed');
    };
    await expect(persist()).rejects.toThrow('write failed');
  });
  expect(context.replaceDocument).toHaveBeenLastCalledWith({ name: 'unsaved' });
  expect(context.markDirty).toHaveBeenLastCalledWith(true);
  expect(context.markClean).not.toHaveBeenCalled();
  expect(screen.getByRole('textbox')).toHaveValue('{"name":"unsaved"}');
});

it('preserves unknown JSON fields and prevents saving invalid JSON', () => {
  let save!: () => void | Promise<void>;
  const replaceDocument = vi.fn();
  const context = {
    replaceDocument,
    markDirty: vi.fn(),
    onSaveRequest: (handler: typeof save) => {
      save = handler;
      return () => {};
    },
  } as unknown as CanvasRendererDocumentContext;
  render(<JsonDocumentEditor content={{ custom: { untouched: true } }} document={context} />);
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '{"custom":{"untouched":true},"extra":[1]}' } });
  expect(replaceDocument).toHaveBeenLastCalledWith({ custom: { untouched: true }, extra: [1] });
  fireEvent.change(input, { target: { value: '{invalid' } });
  act(() => {
    expect(() => save()).toThrow();
  });
  expect(replaceDocument).toHaveBeenCalledTimes(2);
  expect(replaceDocument).toHaveBeenLastCalledWith('{invalid');
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

it('shares history between form and JSON, preserves invalid drafts, and clears history on external replacement', () => {
  let undo!: () => void;
  let redo!: () => void;
  const replaceDocument = vi.fn();
  const reportUndoRedoState = vi.fn();
  const context = {
    replaceDocument,
    markDirty: vi.fn(),
    onSaveRequest: () => () => {},
    onUndoRequest: (handler: () => void) => {
      undo = handler;
      return () => {};
    },
    onRedoRequest: (handler: () => void) => {
      redo = handler;
      return () => {};
    },
    reportUndoRedoState,
  } as CanvasRendererDocumentContext;
  const form = (value: object, change: (value: object) => void) => (
    <button onClick={() => change({ ...value, name: 'changed' })}>修改名称</button>
  );
  const view = render(
    <JsonDocumentEditor
      content={{ name: 'original', rule: [1] }}
      document={context}
      renderForm={form}
    />,
  );
  fireEvent.click(screen.getByText('修改名称'));
  fireEvent.click(screen.getByRole('button', { name: 'JSON', exact: true }));
  expect(JSON.parse((screen.getByRole('textbox') as HTMLTextAreaElement).value)).toEqual({
    name: 'changed',
    rule: [1],
  });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '{broken' } });
  expect(screen.getByRole('button', { name: '模型表单' })).toBeDisabled();
  expect(replaceDocument).toHaveBeenLastCalledWith('{broken');
  act(() => undo());
  act(() => undo());
  expect(replaceDocument).toHaveBeenLastCalledWith({ name: 'original', rule: [1] });
  act(() => redo());
  expect(replaceDocument).toHaveBeenLastCalledWith({ name: 'changed', rule: [1] });
  const changesBeforeReveal = replaceDocument.mock.calls.length;
  view.rerender(
    <JsonDocumentEditor
      content={{ name: 'changed', rule: [1] }}
      document={context}
      renderForm={form}
      formActivation={1}
    />,
  );
  expect(screen.getByText('修改名称')).toBeInTheDocument();
  expect(replaceDocument).toHaveBeenCalledTimes(changesBeforeReveal);
  act(() => undo());
  expect(replaceDocument).toHaveBeenLastCalledWith({ name: 'original', rule: [1] });
  fireEvent.click(screen.getByRole('button', { name: 'JSON', exact: true }));
  view.rerender(
    <JsonDocumentEditor content={{ name: 'remote' }} document={context} renderForm={form} />,
  );
  expect(reportUndoRedoState).toHaveBeenLastCalledWith({ canUndo: false, canRedo: false });
  act(() => undo());
  expect(JSON.parse((screen.getByRole('textbox') as HTMLTextAreaElement).value)).toEqual({
    name: 'remote',
  });
});

it('displays read-only documents without permitting edits', () => {
  render(<JsonDocumentEditor content={{ entities: [] }} readOnlyReason="只读版本" />);
  expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
  expect(screen.getByRole('status')).toHaveTextContent('只读版本');
});

it('imports through the renderer bridge as an undoable edit and preserves it when the host echoes content', () => {
  let handlers!: { get: () => unknown; replace: (content: object) => void };
  let undo!: () => void;
  const replaceDocument = vi.fn();
  const context = {
    replaceDocument,
    markDirty: vi.fn(),
    onSaveRequest: () => () => {},
    onUndoRequest: (callback: () => void) => {
      undo = callback;
      return () => {};
    },
    registerWorkingDocumentHandlers: (value: typeof handlers) => {
      handlers = value;
      return () => {};
    },
  } as unknown as CanvasRendererDocumentContext;
  const view = render(
    <JsonDocumentEditor content={{ name: 'before', extra: [1] }} document={context} />,
  );
  act(() => handlers.replace({ name: 'imported', extra: [2] }));
  expect(handlers.get()).toEqual({ name: 'imported', extra: [2] });
  view.rerender(
    <JsonDocumentEditor content={{ name: 'imported', extra: [2] }} document={context} />,
  );
  act(() => undo());
  expect(handlers.get()).toEqual({ name: 'before', extra: [1] });
  expect(replaceDocument).toHaveBeenLastCalledWith({ name: 'before', extra: [1] });
});

it('commits a focused edit before host undo/save and does not create no-op history', () => {
  let undo!: () => void;
  let save!: () => void | Promise<void>;
  const replaceDocument = vi.fn();
  const context = {
    replaceDocument,
    markDirty: vi.fn(),
    reportUndoRedoState: vi.fn(),
    onUndoRequest: (handler: () => void) => {
      undo = handler;
      return () => {};
    },
    onSaveRequest: (handler: () => void | Promise<void>) => {
      save = handler;
      return () => {};
    },
  } as unknown as CanvasRendererDocumentContext;
  function Harness() {
    const session = useJsonDocumentSession({ content: { name: 'a' }, document: context });
    return (
      <input
        aria-label="batch"
        value={session.source}
        onFocus={session.beginEdit}
        onBlur={session.commitEdit}
        onChange={(event) => session.change(event.target.value)}
      />
    );
  }
  render(<Harness />);
  const input = screen.getByLabelText('batch');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '{"name":"b"}' } });
  fireEvent.change(input, { target: { value: '{"name":"bc"}' } });
  act(() => undo());
  expect(replaceDocument).toHaveBeenLastCalledWith({ name: 'a' });
  fireEvent.blur(input);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '{broken' } });
  act(() => {
    expect(() => save()).toThrow();
  });
  act(() => undo());
  expect(replaceDocument).toHaveBeenLastCalledWith({ name: 'a' });
});
