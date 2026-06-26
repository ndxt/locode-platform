/* @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { ReactPageEditor } from './ReactPageEditor';
import { createReactPageTemplate } from './react-page-template';

vi.mock('@shenbi/monaco-tools', () => ({
  MonacoContent: ({
    value,
    readOnly,
    onChange,
  }: {
    value?: string;
    readOnly?: boolean;
    onChange?: (value: string) => void;
  }) => (
    <textarea
      aria-label="React page source"
      readOnly={readOnly}
      value={value ?? ''}
      onChange={(event) => onChange?.(event.currentTarget.value)}
    />
  ),
}));

function createDocumentContext(): CanvasRendererDocumentContext & {
  saveCallbacks: Set<() => void>;
} {
  const saveCallbacks = new Set<() => void>();
  return {
    saveCallbacks,
    markDirty: vi.fn(),
    replaceDocument: vi.fn(),
    onSaveRequest: vi.fn((callback) => {
      saveCallbacks.add(callback);
      return () => {
        saveCallbacks.delete(callback);
      };
    }),
    onUndoRequest: vi.fn(() => () => undefined),
    onRedoRequest: vi.fn(() => () => undefined),
    reportUndoRedoState: vi.fn(),
  };
}

describe('ReactPageEditor', () => {
  it('pushes source edits into the renderer document context', () => {
    const document = createDocumentContext();
    const source = createReactPageTemplate('Demo');

    render(
      <ReactPageEditor
        file={{ id: 'page-1', name: 'Demo', type: 'react-page' }}
        content={source}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: {},
        }}
        document={document}
      />,
    );

    fireEvent.change(screen.getByLabelText('React page source'), {
      target: { value: `${source}\nconst localValue = 1;` },
    });

    expect(document.replaceDocument).toHaveBeenCalledWith(`${source}\nconst localValue = 1;`);
    expect(document.markDirty).toHaveBeenCalledWith(true);
  });

  it('marks the renderer document clean after host save notification', () => {
    const document = createDocumentContext();

    render(
      <ReactPageEditor
        file={{ id: 'page-1', name: 'Demo', type: 'react-page' }}
        content={createReactPageTemplate('Demo')}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: {},
        }}
        document={document}
      />,
    );

    for (const callback of document.saveCallbacks) {
      callback();
    }

    expect(document.markDirty).toHaveBeenCalledWith(false);
  });
});
