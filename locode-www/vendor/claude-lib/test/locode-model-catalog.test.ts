import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { ModelSelector } from '../packages/web-ui/src/chat/ModelSelector.js';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { WebUiEventBus } from '../packages/web-ui/src/protocol.js';
import { LocodeAgentPanel } from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import type { LocodeAgentPanelProps } from '../packages/locode-bridge/src/LocodeAgentPanel.js';

const { createHost } = vi.hoisted(() => ({ createHost: vi.fn(() => new Promise(() => {})) }));
vi.mock('@local/claude-code-agent-locode-mcp/browser', () => ({
  LocodeArtifactService: class {},
  MemoryStageRepository: class {},
  workspaceDirectoryId: vi.fn(),
  LOCODE_DICTIONARY_CREATE_TOOL_NAME: 'dictionary-create',
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME: 'dictionary-update',
}));
vi.mock('@shenbi/editor-core', () => ({ FILE_TYPE_EXTENSIONS: {} }));
vi.mock('../packages/locode-bridge/src/runtimeHost.js', () => ({
  createLocodeRuntimeHost: createHost,
  listRuntimeAttachmentHistory: vi.fn(),
  runtimeAttachmentsFromFiles: vi.fn(),
}));
vi.mock('@local/claude-code-agent-web-ui', async () => {
  const actual = await import('../packages/web-ui/src/index.js');
  return {
    ...actual,
    ChatPanel: ({
      snapshot,
      bus,
      onRetryModelOptions,
    }: {
      snapshot: ChatSnapshot;
      bus: WebUiEventBus;
      onRetryModelOptions?(): void;
    }) =>
      createElement(ModelSelector, {
        options: snapshot.modelOptions,
        selection: snapshot.modelSelection,
        status: snapshot.modelOptionsStatus,
        disabled: snapshot.hostStatus === 'loading',
        focusToken: 0,
        onApply: (selection) => bus.publish({ type: 'chat.model.select', selection }),
        onRetry: onRetryModelOptions,
      }),
  };
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
beforeEach(() => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  createHost.mockClear();
  vi.unstubAllGlobals();
});

describe('Locode model catalog recovery', () => {
  it('offers retry in the failed picker and uses only the recovered catalog for selection', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    const onApply = vi.fn();
    const onRetry = vi.fn();
    const props = {
      options: catalog(),
      selection: { provider: 'zhipu', model: 'glm-5.3' },
      focusToken: 0,
      disabled: false,
      onApply,
      onRetry,
    };
    await act(async () =>
      root?.render(createElement(ModelSelector, { ...props, status: 'error' })),
    );
    expect(container.querySelector<HTMLButtonElement>('.model-selector-trigger')?.disabled).toBe(
      true,
    );
    await act(async () => container.querySelector<HTMLButtonElement>('.icon-button')?.click());
    expect(onRetry).toHaveBeenCalledOnce();
    expect(onApply).not.toHaveBeenCalled();
    await act(async () =>
      root?.render(createElement(ModelSelector, { ...props, status: 'ready' })),
    );
    await act(async () =>
      container.querySelector<HTMLButtonElement>('.model-selector-trigger')?.click(),
    );
    const options = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    expect(options.map((option) => option.textContent)).toEqual(['glm-5.4', 'glm-5.3', 'go-model']);
    await act(async () => options[2]?.click());
    expect(onApply).toHaveBeenCalledWith({ provider: 'go', model: 'go-model' });
  });

  it('keeps saved selections and runtime untouched while unavailable, then retries the real catalog', async () => {
    const saved = {
      modelSelection: { provider: 'zhipu', model: 'glm-5.3' },
      modelSelectionByEngine: {
        claude: { provider: 'zhipu', model: 'glm-5.3' },
        pi: { provider: 'zhipu', model: 'glm-5.3' },
      },
    };
    const setJSON = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(catalog()), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const container = await renderPanel(saved, setJSON);

    expect(container.textContent).toMatch(/模型配置加载失败|Model configuration unavailable/);
    expect(container.textContent).not.toContain('openai/gpt-4.1-mini');
    expect(container.querySelector<HTMLButtonElement>('.model-selector-trigger')?.disabled).toBe(
      true,
    );
    expect(createHost).not.toHaveBeenCalled();
    expect(setJSON).not.toHaveBeenCalled();
    expect(saved.modelSelection).toEqual({ provider: 'zhipu', model: 'glm-5.3' });

    await act(async () => container.querySelector<HTMLButtonElement>('.icon-button')?.click());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('zhipu/glm-5.3');
    expect(createHost).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'zhipu', model: 'glm-5.3' }),
    );
    expect(setJSON).toHaveBeenCalledWith(
      'ai-agents',
      'runtime-preferences',
      expect.objectContaining({ modelSelection: { provider: 'zhipu', model: 'glm-5.3' } }),
    );
    expect(setJSON.mock.calls.every((call) => call[2].modelSelection.provider === 'zhipu')).toBe(
      true,
    );
  });

  it.each([
    { providers: [] },
    { defaultProvider: 'openai', providers: [{ provider: 'zhipu', models: ['glm-5.3'] }] },
    {
      providers: [
        { provider: 'zhipu', models: ['glm-5.3'] },
        { provider: 'openai', models: [] },
      ],
    },
    {
      defaultProvider: 'zhipu',
      defaultModel: 'missing',
      providers: [{ provider: 'zhipu', models: ['glm-5.3'] }],
    },
  ])('rejects malformed catalog %j instead of inventing a configured default', async (payload) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(payload))));
    const setJSON = vi.fn().mockResolvedValue(undefined);
    const container = await renderPanel(
      { modelSelection: { provider: 'zhipu', model: 'glm-5.3' } },
      setJSON,
    );
    expect(container.textContent).toMatch(/模型配置加载失败|Model configuration unavailable/);
    expect(container.textContent).not.toContain('gpt-4.1-mini');
    expect(createHost).not.toHaveBeenCalled();
    expect(setJSON).not.toHaveBeenCalled();
  });

  it('shows a loading label and prevents opening an incomplete catalog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const setJSON = vi.fn().mockResolvedValue(undefined);
    const container = await renderPanel(
      { modelSelection: { provider: 'zhipu', model: 'glm-5.3' } },
      setJSON,
    );
    expect(container.textContent).toMatch(/正在加载模型配置|Loading model configuration/);
    expect(container.querySelector<HTMLButtonElement>('.model-selector-trigger')?.disabled).toBe(
      true,
    );
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(createHost).not.toHaveBeenCalled();
    expect(setJSON).not.toHaveBeenCalled();
  });
});

async function renderPanel(saved: unknown, setJSON: ReturnType<typeof vi.fn>) {
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const props = {
    options: {
      getProjectId: () => 'model-catalog-project',
      vfs: {},
    },
    pluginContext: {
      persistence: {
        getJSON: vi.fn().mockResolvedValue(saved),
        setJSON,
      },
    },
  } as unknown as LocodeAgentPanelProps;
  await act(async () => root?.render(createElement(LocodeAgentPanel, props)));
  return container;
}

function catalog() {
  return {
    defaultProvider: 'zhipu',
    defaultModel: 'glm-5.4',
    providers: [
      { provider: 'zhipu', models: ['glm-5.4', 'glm-5.3'], defaultModel: 'glm-5.4' },
      { provider: 'go', models: ['go-model'], defaultModel: 'go-model' },
    ],
  };
}
