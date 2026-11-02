/* @vitest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { changeLanguage } from '@shenbi/i18n';
import { Button } from 'antd';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import {
  ReactPageEditor,
  ReactPagePreviewBoundary,
  resolveReactPageClickTarget,
} from './ReactPageEditor';
import { createReactPageTemplate } from './react-page-template';
import { ReactPageModuleEditor } from './ReactPageModuleEditor';
import { RendererDocumentProvider } from '../../../editor-core/src/renderer-document-provider';

const monacoChanges = vi.hoisted(() => ({
  onChange: undefined as ((value: string) => void) | undefined,
}));

const externalDepsMock = vi.hoisted(() => ({
  loadReactPageExternalDependency: vi.fn(),
  loadReactPageExternalModules: vi.fn(),
  readReactPageExternalConfig: vi.fn(() => ({})),
}));

vi.mock('./react-page-external-deps', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./react-page-external-deps')>();
  return {
    ...actual,
    loadReactPageExternalDependency: externalDepsMock.loadReactPageExternalDependency,
    loadReactPageExternalModules: externalDepsMock.loadReactPageExternalModules,
    readReactPageExternalConfig: externalDepsMock.readReactPageExternalConfig,
  };
});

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
  }) => {
    monacoChanges.onChange = onChange;
    return (
      <textarea
        aria-label="React page source"
        data-model-uri={modelUri}
        readOnly={readOnly}
        value={value ?? ''}
        onChange={(event) => onChange?.(event.currentTarget.value)}
      />
    );
  },
}));

afterEach(async () => {
  externalDepsMock.loadReactPageExternalDependency.mockReset();
  externalDepsMock.loadReactPageExternalModules.mockReset();
  externalDepsMock.readReactPageExternalConfig.mockReset();
  externalDepsMock.readReactPageExternalConfig.mockReturnValue({});
  cleanup();
  await changeLanguage('zh-CN');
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
  it.each([
    ['react-page', ReactPageEditor],
    ['react-page-module', ReactPageModuleEditor],
  ] as const)(
    'does not treat a %s working-content echo as a successful save',
    (docType, Editor) => {
      const initial = createReactPageTemplate('Echo');
      const provider = new RendererDocumentProvider({
        fileId: 'echo',
        docType,
        initialContent: initial,
      });
      const props = {
        file: { id: 'echo', name: 'Echo', type: docType },
        surface: { readOnly: false },
        environment: {},
        canvasHost: { selection: {}, editing: {}, overlay: {}, interaction: {} },
        document: provider,
      };
      const { rerender } = render(<Editor {...props} content={initial} />);
      const edited = `${initial}\nconst edited = 1;`;
      fireEvent.change(screen.getByLabelText('React page source'), { target: { value: edited } });
      rerender(<Editor {...props} content={provider.getDocument()} />);
      expect(provider.getState().isDirty).toBe(true);
      act(() => monacoChanges.onChange?.(edited));
      expect(provider.getState().isDirty).toBe(true);

      // A host-side import is an unsaved replacement too. Monaco setValue emits
      // the accepted prop value, but that callback is not a persistence receipt.
      const imported = `${initial}\nconst imported = 2;`;
      act(() => {
        provider.replaceDocument(imported);
        provider.markDirty(true);
      });
      rerender(<Editor {...props} content={imported} />);
      act(() => monacoChanges.onChange?.(imported));
      expect(provider.getState().isDirty).toBe(true);
      expect(provider.getDocument()).toBe(imported);

      act(() => provider.notifySaved(imported));
      expect(provider.getState().isDirty).toBe(false);
      fireEvent.change(screen.getByLabelText('React page source'), {
        target: { value: `${imported}\n// next` },
      });
      expect(provider.getState().isDirty).toBe(true);
    },
  );

  it('updates bilingual editor chrome while keeping unsaved TSX and the document subscriptions', async () => {
    await changeLanguage('zh-CN');
    const source = createReactPageTemplate('我的页面');
    const document = createDocumentContext();
    render(
      <ReactPageEditor
        file={{ id: 'i18n-page', name: '我的页面', type: 'react-page' }}
        content={source}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{ selection: {}, editing: {}, overlay: {}, interaction: {} }}
        document={document}
      />,
    );
    const input = screen.getByLabelText('React page source');
    const edited = `${source}\nconst userDraft = '未保存';`;
    fireEvent.change(input, { target: { value: edited } });
    await waitFor(() =>
      expect(screen.getByTestId('react-page-compile-status').textContent).toBe('编译成功'),
    );
    expect(document.markDirty).toHaveBeenLastCalledWith(true);
    const subscriptionCount = vi.mocked(document.onSaveRequest).mock.calls.length;
    const markDirtyCount = vi.mocked(document.markDirty).mock.calls.length;
    await act(async () => {
      await changeLanguage('en-US');
    });
    await waitFor(() =>
      expect(screen.getByTestId('react-page-compile-status').textContent).toBe('Compiled'),
    );
    expect(
      screen.getByRole('separator', { name: 'Resize the React Page code and canvas areas' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('React page source')).toBe(input);
    expect((input as HTMLTextAreaElement).value).toBe(edited);
    expect(document.replaceDocument).toHaveBeenLastCalledWith(edited);
    expect(vi.mocked(document.markDirty).mock.calls.length).toBe(markDirtyCount);
    expect(vi.mocked(document.onSaveRequest).mock.calls.length).toBe(subscriptionCount);
    expect(screen.getAllByText('我的页面')).toHaveLength(2);
  });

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

  it('renders source code beside a JSON-style canvas stage with runtime preview entry', () => {
    const onOpenRuntimePage = vi.fn();
    const source = createReactPageTemplate('Demo');

    const { container } = render(
      <ReactPageEditor
        file={{ id: 'page-1', name: 'Demo', type: 'react-page' }}
        content={source}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: { onOpenRuntimePage },
        }}
        document={createDocumentContext()}
      />,
    );

    expect(screen.getByLabelText('React page source')).toBeTruthy();
    expect(
      screen.getByRole('separator', { name: '调整 React Page 代码和画布区域宽度' }),
    ).toBeTruthy();
    expect(container.querySelector('.canvas-grid')).not.toBeNull();
    expect(container.querySelector('.stage-viewport')).not.toBeNull();
    expect(container.querySelector('.device-preview-bar')).not.toBeNull();
    expect(container.querySelector('.canvas-zoom-hud')).not.toBeNull();
    expect(screen.getByText('1920')).toBeTruthy();
    expect(screen.getByText('1080')).toBeTruthy();
    expect(screen.queryByText('Preview')).toBeNull();
    expect(screen.queryByRole('button', { name: '代码' })).toBeNull();
    expect(screen.queryByRole('button', { name: '分屏' })).toBeNull();
    expect(screen.queryByRole('button', { name: '预览' })).toBeNull();
    expect(container.querySelector('.selection-overlay')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '打开运行时页面' }));

    expect(onOpenRuntimePage).toHaveBeenCalledTimes(1);
  });

  it('collects owned sidecar module files for the runtime preview', async () => {
    const source = `import Demo from './demo';

export default function Page() {
  return <Demo />;
}`;
    const moduleSource = `export default function Demo() {
  return <strong>来自模块</strong>;
}`;

    render(
      <ReactPageEditor
        file={{
          id: 'page-1',
          name: 'Demo',
          type: 'react-page',
          path: '/React Page 示例/Demo.page.tsx',
        }}
        content={source}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: {},
        }}
        filesystem={{
          listTree: vi.fn(async () => [
            {
              id: 'react-page-module-dir:page-1:root',
              name: 'Demo.modules',
              type: 'directory',
              path: '/React Page 示例/Demo.modules',
            },
            {
              id: 'react-page-module:page-1:.%2Fdemo.tsx',
              name: 'demo',
              type: 'file',
              docType: 'react-page-module',
              path: '/React Page 示例/Demo.modules/demo.tsx',
            },
          ]),
          readFile: vi.fn(async (fileId: string) =>
            fileId === 'react-page-module:page-1:.%2Fdemo.tsx' ? moduleSource : source,
          ),
        }}
        document={createDocumentContext()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('来自模块')).toBeTruthy();
    });
  });

  it('retains readable modules and unsaved source when another module fails, then retries it', async () => {
    const document = createDocumentContext();
    let failing = true;
    const readFile = vi.fn(async (id: string) => {
      if (id.endsWith('broken.tsx')) {
        if (failing) throw new Error('Broken module body is unavailable');
        return 'export const fixed = true;';
      }
      return 'export default function Good() { return <strong>保留的可用模块</strong>; }';
    });
    render(
      <ReactPageEditor
        file={{ id: 'module-errors', name: 'Demo', type: 'react-page', path: '/Demo.page.tsx' }}
        content={"import Good from './good'; export default Good;"}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{ selection: {}, editing: {}, overlay: {}, interaction: {} }}
        filesystem={{
          listTree: vi.fn(async () => [
            {
              id: 'react-page-module-dir:module-errors:root',
              name: 'Demo.modules',
              type: 'directory',
              path: '/Demo.modules',
            },
            ...['good', 'broken'].map((name) => ({
              id: `react-page-module:module-errors:./${name}.tsx`,
              name,
              type: 'file' as const,
              docType: 'react-page-module',
              path: `/Demo.modules/${name}.tsx`,
            })),
          ]),
          readFile,
        }}
        document={document}
      />,
    );
    await waitFor(() => expect(screen.getByText('保留的可用模块')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Broken module body is unavailable');
    const edited = "import Good from './good'; export default Good; // unsaved";
    fireEvent.change(screen.getByLabelText('React page source'), { target: { value: edited } });
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: '重试读取模块' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect((screen.getByLabelText('React page source') as HTMLTextAreaElement).value).toBe(edited);
    await waitFor(() => expect(screen.getByText('保留的可用模块')).toBeTruthy());
    expect(readFile.mock.calls.filter(([id]) => id.endsWith('broken.tsx'))).toHaveLength(2);
    expect(document.markDirty).toHaveBeenLastCalledWith(true);
  });

  it('collects sidecar module files when the active file path is unavailable', async () => {
    const source = `import Demo from './demo';

export default function Page() {
  return <Demo />;
}`;
    const moduleSource = `export default function Demo() {
  return <strong>路径缺失模块</strong>;
}`;

    render(
      <ReactPageEditor
        file={{
          id: 'page-1',
          name: 'Demo',
          type: 'react-page',
        }}
        content={source}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: {},
        }}
        filesystem={{
          listTree: vi.fn(async () => [
            {
              id: 'react-page-module-dir:page-1:root',
              name: 'Demo.modules',
              type: 'directory',
              path: '/React Page 示例/Demo.modules',
            },
            {
              id: 'module-demo-random-id',
              name: 'demo',
              type: 'file',
              docType: 'react-page-module',
              path: '/React Page 示例/Demo.modules/demo.tsx',
            },
          ]),
          readFile: vi.fn(async (fileId: string) =>
            fileId === 'module-demo-random-id' ? moduleSource : source,
          ),
        }}
        document={createDocumentContext()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('路径缺失模块')).toBeTruthy();
    });
  });

  it('selects an instrumented JSX element from the canvas and opens the props inspector', async () => {
    const requestInspectorTab = vi.fn();
    const source = createReactPageTemplate('Demo');

    const { container } = render(
      <ReactPageEditor
        file={{ id: 'page-1', name: 'Demo', type: 'react-page' }}
        content={source}
        surface={{ readOnly: false }}
        environment={{}}
        canvasHost={{
          selection: {},
          editing: {},
          overlay: {},
          interaction: { requestInspectorTab },
        }}
        document={createDocumentContext()}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector('[data-shenbi-node-id="0"]')).not.toBeNull();
    });

    fireEvent.click(container.querySelector('[data-shenbi-node-id="0"]') as Element);

    expect(requestInspectorTab).toHaveBeenCalledWith('react-page.props');
  });

  it('recognizes click targets from an iframe document realm', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const iframeDocument = iframe.contentDocument;
    expect(iframeDocument).toBeTruthy();
    const iframeButton = iframeDocument!.createElement('button');
    iframeDocument!.body.appendChild(iframeButton);

    expect(iframeButton instanceof Element).toBe(false);
    expect(resolveReactPageClickTarget(iframeButton)).toBe(iframeButton);

    document.body.removeChild(iframe);
  });

  it('keeps Ant Design loading transitions safe in the iframe document realm', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    function IframePortal({ children }: { children: React.ReactNode }) {
      const iframe = React.useMemo(() => {
        const element = document.createElement('iframe');
        element.title = 'React Page iframe preview';
        return element;
      }, []);
      const [portalRoot, setPortalRoot] = React.useState<HTMLElement | null>(null);
      React.useEffect(() => {
        document.body.appendChild(iframe);
        setPortalRoot(iframe.contentDocument?.body ?? null);
        return () => iframe.remove();
      }, [iframe]);
      return portalRoot ? createPortal(children, portalRoot) : null;
    }

    function LoadingButton() {
      const [loading, setLoading] = React.useState(false);
      React.useEffect(() => setLoading(true), []);
      return <Button loading={loading}>提交</Button>;
    }

    render(
      <IframePortal>
        <ReactPagePreviewBoundary renderMode="iframe">
          <LoadingButton />
        </ReactPagePreviewBoundary>
      </IframePortal>,
    );

    await waitFor(() => {
      const iframeBody = document.querySelector<HTMLIFrameElement>(
        'iframe[title="React Page iframe preview"]',
      )?.contentDocument?.body;
      expect(iframeBody?.querySelector('button')?.textContent?.replace(/\s/g, '')).toContain(
        '提交',
      );
    });
    expect(consoleError.mock.calls.flat().map(String).join(' ')).not.toContain('scrollWidth');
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

  it.each([
    ['react-page', ReactPageEditor],
    ['react-page-module', ReactPageModuleEditor],
  ] as const)(
    'keeps %s edits dirty until persistence and accepts the chosen conflict body without echoing old source',
    (_docType, Editor) => {
      const document = createDocumentContext();
      const source = createReactPageTemplate('Demo');
      const props = {
        file: { id: 'page-1', name: 'Demo', type: _docType },
        surface: { readOnly: false },
        environment: {},
        canvasHost: { selection: {}, editing: {}, overlay: {}, interaction: {} },
        document,
      };
      const { rerender } = render(<Editor {...props} content={source} />);
      const edited = `${source}\nconst localEdit = 1;`;
      fireEvent.change(screen.getByLabelText('React page source'), {
        target: { value: edited },
      });
      expect(document.replaceDocument).toHaveBeenLastCalledWith(edited);
      expect(document.markDirty).toHaveBeenLastCalledWith(true);

      // The host requests a flush before the VFS write; a rejected save must
      // leave the local edit dirty and available to the shared conflict dialog.
      for (const callback of document.saveCallbacks) callback();
      expect(document.markDirty).not.toHaveBeenCalledWith(false);

      const chosen = `${source}\nconst serverValue = 2;`;
      vi.mocked(document.replaceDocument).mockClear();
      rerender(<Editor {...props} content={chosen} />);
      expect((screen.getByLabelText('React page source') as HTMLTextAreaElement).value).toBe(
        chosen,
      );
      expect(document.replaceDocument).not.toHaveBeenCalled();

      const nextEdit = `${chosen}\nconst nextEdit = 3;`;
      fireEvent.change(screen.getByLabelText('React page source'), {
        target: { value: nextEdit },
      });
      expect(document.replaceDocument).toHaveBeenLastCalledWith(nextEdit);
      expect(document.markDirty).toHaveBeenLastCalledWith(true);
    },
  );

  it('loads static external imports before reporting the preview as compiled', async () => {
    externalDepsMock.loadReactPageExternalModules.mockResolvedValue({
      dayjs: {
        __esModule: true,
        default: () => ({
          format: () => '2026-07-01',
        }),
      },
    });
    const source = `import dayjs from 'dayjs';

type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: { pageId?: string; appId?: string };
};

export default function Page({ React }: ReactPageProps) {
  return <main>{dayjs('2026-07-01').format('YYYY-MM-DD')}</main>;
}
`;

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

    await waitFor(() => {
      expect(externalDepsMock.loadReactPageExternalModules).toHaveBeenCalledWith(
        ['dayjs'],
        expect.objectContaining({ config: {} }),
      );
      expect(screen.getByTestId('react-page-compile-status').textContent).toBe('编译成功');
    });
  });
});
