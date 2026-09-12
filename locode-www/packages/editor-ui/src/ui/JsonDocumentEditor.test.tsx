import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { JsonDocumentEditor } from './JsonDocumentEditor';
afterEach(cleanup);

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
  expect(replaceDocument).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

it('displays read-only documents without permitting edits', () => {
  render(<JsonDocumentEditor content={{ entities: [] }} readOnlyReason="只读版本" />);
  expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
  expect(screen.getByRole('status')).toHaveTextContent('只读版本');
});
