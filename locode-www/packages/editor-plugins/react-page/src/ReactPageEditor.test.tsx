/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { ReactPageEditor } from './ReactPageEditor';
import { createReactPageTemplate } from './react-page-template';

vi.mock('@shenbi/monaco-tools', () => ({
  monaco: {
    languages: {
      typescript: {
        JsxEmit: { React: 2 },
        ModuleKind: { ESNext: 99 },
        ModuleResolutionKind: { NodeJs: 2 },
        ScriptTarget: { ES2020: 7 },
        typescriptDefaults: {
          addExtraLib: vi.fn(),
          getCompilerOptions: vi.fn(() => ({})),
          setCompilerOptions: vi.fn(),
        },
      },
    },
  },
  setupMonacoWorkers: vi.fn(),
  MonacoContent: ({
    value,
    readOnly,
    modelUri,
    onChange,
  }: {
    value?: string;
    readOnly?: boolean;
    modelUri?: string;
    onChange?: (value: string) => void;
  }) => (
    <textarea
      aria-label="React page source"
      data-model-uri={modelUri}
      readOnly={readOnly}
      value={value ?? ''}
      onChange={(event) => onChange?.(event.currentTarget.value)}
    />
  ),
}));

afterEach(() => {
  cleanup();
});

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
  it('uses a TSX Monaco model URI for react page source', () => {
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
        document={createDocumentContext()}
      />,
    );

    expect(screen.getByLabelText('React page source').getAttribute('data-model-uri')).toBe(
      'file:///locode/react-pages/page-1.page.tsx',
    );
  });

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
