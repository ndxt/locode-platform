import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { WebUiEvent, WebUiEventBus } from '../packages/web-ui/src/protocol.js';
import type {
  AgentStreamEvent,
  EnqueueUserInput,
  QueuedUserInput,
  RuntimeAttachment,
  RuntimeMessage,
} from '../packages/core/src/protocol/events.js';
import {
  LocodeAgentPanel,
  type LocodeAgentPanelProps,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js';

import { publishLocodeAgentCompose } from '../packages/locode-bridge/src/composeBridge.js';
import { buildAtSuggestions } from '../packages/web-ui/src/chat/atSuggestions.js';
import { LocodeSpecialtySession } from '../packages/locode-bridge/src/locodeSpecialtyTools.js';

const state = vi.hoisted(() => ({
  createHost: vi.fn(),
  nativeCommand: vi.fn(),
  workspaceRead: undefined as Promise<void> | undefined,
  workspaceFiles: [] as { name: string; path: string; isFile: boolean; isDirectory: boolean }[],
  snapshot: undefined as ChatSnapshot | undefined,
  bus: undefined as WebUiEventBus | undefined,
  attachment: { type: 'file', name: 'notes.txt', uri: 'attachment://notes' } as RuntimeAttachment,
}));
vi.mock('../packages/locode-bridge/src/runtimeHost.js', () => ({
  createLocodeRuntimeHost: state.createHost,
  listRuntimeAttachmentHistory: vi.fn(async () => []),
  runtimeAttachmentsFromFiles: vi.fn(async () => [state.attachment]),
}));
vi.mock('../packages/locode-bridge/src/locodeWorkspaceAdapter.js', () => ({
  isLocodeDatabaseSnapshotReference: () => false,
  createLocodeWorkspaceAdapter: () => ({
    cwd: () => '/workspace',
    listFiles: async () => {
      await state.workspaceRead;
      return state.workspaceFiles;
    },
    dispose() {},
  }),
}));
vi.mock('@local/claude-code-agent-web-ui', async () => ({
  ...(await import('../packages/web-ui/src/index.js')),
  ChatPanel: ({ snapshot, bus }: { snapshot: ChatSnapshot; bus: WebUiEventBus }) => {
    state.snapshot = snapshot;
    state.bus = bus;
    return createElement('pre', null, JSON.stringify(snapshot.items));
  },
}));

let root: Root | undefined;
let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('sessionStorage', dom.window.sessionStorage);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        defaultProvider: 'openai',
        defaultModel: 'fixture',
        providers: [{ provider: 'openai', models: ['fixture'] }],
      }),
    ),
  );
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  container.remove();
  state.createHost.mockReset();
  state.nativeCommand.mockReset();
  state.snapshot = undefined;
  state.bus = undefined;
  state.workspaceFiles = [];
  state.workspaceRead = undefined;
  state.attachment = { type: 'file', name: 'notes.txt', uri: 'attachment://notes' };
  vi.unstubAllGlobals();
});

async function publish(event: WebUiEvent) {
  await act(async () => state.bus!.publish(event));
}
async function renderPanel(
  host: ReturnType<typeof fakeHost>,
  optionOverrides: Partial<LocodeAgentPanelProps['options']> = {},
  initialPreferences?: { subagentsEnabled?: boolean; activeEngineId?: 'claude' | 'pi' },
) {
  state.createHost.mockResolvedValue(host);
  const props = {
    options: {
      getProjectId: () => 'app',
      getLocodeContext: () => ({ applicationId: 'app', topUnit: 'tenant', userCode: 'alice' }),
      vfs: {},
      ...optionOverrides,
    },
    pluginContext: {
      commands: { execute: state.nativeCommand },
      persistence: { getJSON: async () => initialPreferences, setJSON: async () => {} },
    },
  } as unknown as LocodeAgentPanelProps;
  root = createRoot(container);
  await act(async () => root!.render(createElement(LocodeAgentPanel, props)));
}
async function mount(
  host: ReturnType<typeof fakeHost>,
  optionOverrides: Partial<LocodeAgentPanelProps['options']> = {},
  prompt = 'Original development request',
) {
  await renderPanel(host, optionOverrides);
  await publish({ type: 'chat.prompt.change', value: prompt });
  await publish({ type: 'chat.send' });
  expect(state.snapshot?.running, JSON.stringify(state.snapshot?.items)).toBe(true);
  expect(state.snapshot?.pendingPermissions).toHaveLength(1);
}

describe('Locode Panel running supplementary input', () => {
  it('adds ordinary workspace mentions alongside typed text and uploads without starting a workflow', async () => {
    const session = new LocodeSpecialtySession(
      'app',
      async () => ({}),
      async () => {},
    );
    state.workspaceFiles = [
      {
        path: 'workspace/材料/检索领域知识 规则甲',
        name: '检索领域知识 规则甲.md',
        isFile: true,
        isDirectory: false,
      },
      {
        path: '材料/检索领域知识 规则甲',
        name: '检索领域知识 规则甲.md',
        isFile: true,
        isDirectory: false,
      },
    ];
    const host = Object.assign(fakeHost(), {
      specialty: session,
    });
    await renderPanel(host);
    await publish({ type: 'chat.prompt.change', value: '请核对' });
    await publish({
      type: 'chat.attachFiles',
      files: [new File(['补充条款'], 'notes.txt')],
      source: 'uploaded',
    });
    await act(async () => {
      await publishLocodeAgentCompose(
        {
          applicationId: 'app',
          append: true,
          workspacePaths: ['/workspace/材料/检索领域知识 规则甲', '材料/检索领域知识 规则甲'],
        },
        'alice',
      );
    });
    expect(host.session.send).not.toHaveBeenCalled();
    expect(state.snapshot?.prompt).toBe(
      '请核对 @workspace/材料/检索领域知识 规则甲 @材料/检索领域知识 规则甲 ',
    );
    const attachment = {
      type: 'document',
      name: '检索领域知识 规则甲.md',
      uri: 'workspace/材料/检索领域知识 规则甲',
      mimeType: 'text/markdown',
      metadata: { source: 'workspace', path: 'workspace/材料/检索领域知识 规则甲' },
    };
    expect(state.snapshot?.attachments).toEqual([
      state.attachment,
      attachment,
      expect.objectContaining({ uri: '材料/检索领域知识 规则甲' }),
    ]);
    await publish({ type: 'chat.attachment.clear', index: 2 });
    await publish({
      type: 'chat.prompt.change',
      value: '请核对 @workspace/材料/检索领域知识 规则甲 和上传的附件',
    });
    await publish({ type: 'chat.send' });
    const input = host.session.send.mock.calls[0]?.[0] as {
      text: string;
      attachments?: RuntimeAttachment[];
      executionPolicy?: { preloadSkills?: string[] };
    };
    expect(input.text).toContain('@workspace/材料/检索领域知识 规则甲');
    await expect(
      session.run('search', { query: 'test' }, host.session.id, new AbortController().signal),
    ).rejects.toThrow(/public catalog|requires a request/i);
    expect(input.text).not.toContain(' @材料/检索领域知识 规则甲');
    expect(input.text).not.toContain('<locode_structured_task>');
    expect(input.attachments).toEqual([state.attachment, attachment]);
    expect(input.executionPolicy?.preloadSkills).toBeUndefined();
    await publish({ type: 'chat.stop' });
  });

  it('appends the same @ reference as the menu after a cold file read preserves intervening typing', async () => {
    const file = {
      path: 'workspace/规范/名称 含空格',
      name: '名称 含空格.db.json',
      isFile: true,
      isDirectory: false,
    };
    const hidden = { ...file, path: '.agent-runtime/native.db.json' };
    state.workspaceFiles = [file, hidden];
    await renderPanel(fakeHost());
    let resolveRead!: () => void;
    state.workspaceRead = new Promise<void>((resolve) => {
      resolveRead = resolve;
    });
    const pending = publishLocodeAgentCompose(
      {
        applicationId: 'app',
        workspacePaths: ['/' + file.path, hidden.path, '已移除文件'],
        append: true,
      },
      'alice',
    );
    await publish({ type: 'chat.prompt.change', value: '加载文件期间已输入' });
    await act(async () => {
      resolveRead();
      await pending;
    });
    const imported = { text: state.snapshot?.prompt, attachments: state.snapshot?.attachments };
    expect(imported.text).toBe('加载文件期间已输入 @' + file.path + ' ');
    expect(imported.attachments).toHaveLength(1);
    await publish({ type: 'chat.attachment.clear', index: 0 });
    const before = '加载文件期间已输入 @';
    await publish({ type: 'chat.prompt.change', value: before });
    const [suggestion] = buildAtSuggestions({ files: [file], attachments: [], query: file.path });
    await publish({
      type: 'chat.atSuggestion.select',
      suggestion: suggestion!,
      match: { query: '', start: before.length - 1, end: before.length },
    });
    expect({ text: state.snapshot?.prompt, attachments: state.snapshot?.attachments }).toEqual(
      imported,
    );
  });

  it.each(['claude', 'pi'] as const)(
    'passes curation instructions and file mentions as ordinary input (%s)',
    async (engineId) => {
      const search = vi.fn(async () => ({ items: [], total: 0, confirmedSeq: 2, watermark: 2 }));
      const session = new LocodeSpecialtySession('app', search, async () => {});
      const reference = 'workspace/材料/不要检索领域知识 需求.md';
      state.workspaceFiles = [
        { name: '不要检索领域知识 需求.md', path: reference, isFile: true, isDirectory: false },
      ];
      const host = Object.assign(fakeHost(engineId), { specialty: session });
      await renderPanel(host, {}, { activeEngineId: engineId });
      await act(async () => {
        await publishLocodeAgentCompose(
          {
            applicationId: 'app',
            prompt: '请根据以下材料生成项目领域知识。',
            workspacePaths: [reference],
            append: true,
          },
          'alice',
        );
      });
      expect(state.snapshot?.prompt).toContain('请根据以下材料生成项目领域知识。');
      expect(state.snapshot?.prompt).toContain('@' + reference);
      await publish({ type: 'chat.send' });
      const input = host.session.send.mock.calls[0]?.[0] as {
        executionPolicy?: { preloadSkills?: string[] };
      };
      expect(input.executionPolicy?.preloadSkills).toBeUndefined();
      const lookup = () =>
        session.run('search', { query: '草稿' }, host.session.id, new AbortController().signal);
      await expect(lookup()).resolves.toMatchObject({ total: 0 });
      await publish({ type: 'chat.prompt.change', value: '请停止，不要再检索领域知识' });
      await publish({ type: 'chat.send' });
      await expect(lookup()).rejects.toThrow(/public catalog|requires a request/i);
      await publish({ type: 'chat.stop' });
    },
  );
  it.each(['claude', 'pi'] as const)(
    '%s Stop closes pending root and child permissions and ignores stale approval actions',
    async (engineId) => {
      const host = fakeHost(engineId);
      await renderPanel(host, {}, { activeEngineId: engineId });
      await publish({ type: 'chat.prompt.change', value: 'Prepare the requested file operation' });
      await publish({ type: 'chat.send' });
      const input = host.session.send.mock.calls[0]?.[0] as { trace: { runId: string } };
      for (const [requestId, runId] of [
        ['native-root-permission', input.trace.runId],
        ['native-child-permission', 'child-run'],
      ] as const) {
        await act(async () =>
          host.deliver({
            type: 'permission_request',
            requestId,
            runId,
            toolName: 'mcp__locode_file_operation__commit',
            input: { stageId: 'original-stage' },
            message: 'Awaiting original file operation authorization',
          }),
        );
      }
      expect(state.snapshot?.pendingPermissions).toHaveLength(3);
      await publish({ type: 'chat.stop' });
      expect(state.snapshot?.running).toBe(false);
      expect(state.snapshot?.pendingPermissions).toEqual([]);
      const cards = state.snapshot?.items.filter((item) => item.type === 'permission') ?? [];
      expect(cards).toHaveLength(3);
      expect(cards.every((item) => item.status === 'deny')).toBe(true);
      for (const requestId of [
        'original-permission',
        'native-root-permission',
        'native-child-permission',
      ])
        await publish({
          type: 'permission.resolve',
          requestId,
          decision: { behavior: 'allow', scope: 'session' },
        });
      expect(host.session.resolvePermission).not.toHaveBeenCalled();
      expect(host.session.send).toHaveBeenCalledOnce();
    },
  );

  it.each(['dirty', 'pending', 'conflict', 'local-only'])(
    'sends a plan request in the current session when its Markdown is %s',
    async (status) => {
      const host = fakeHost();
      const getNode = vi.fn(async () => ({
        id: 'local-plan',
        remoteId: status === 'local-only' ? undefined : 'saved-plan',
        type: 'file',
        docType: 'plan',
        path: '/module/研发计划.md',
      }));
      const getFileSyncState = vi.fn(async () => ({ status }));
      const text = '按照当前计划持续开发，先完成研发和审核，不要发布';
      await mount(
        host,
        {
          vfs: { getNode, getFileSyncState } as never,
          getActiveFile: () => ({
            fileId: 'local-plan',
            docType: 'plan',
            filePath: '/module/研发计划.md',
            isDirty: status === 'dirty',
          }),
        },
        text,
      );

      expect(host.session.send).toHaveBeenCalledOnce();
      expect(host.session.send.mock.calls[0]?.[0]).toMatchObject({
        text: expect.stringContaining(text),
      });
      expect(state.snapshot?.currentSessionId).toBe('original-session');
      expect(host.createSession).not.toHaveBeenCalled();
      expect(host.session.dispose).not.toHaveBeenCalled();
      expect(getNode).not.toHaveBeenCalled();
      expect(getFileSyncState).not.toHaveBeenCalled();
      await publish({ type: 'chat.stop' });
    },
  );

  it('queues in the original session without send/permission replay, and preserves pending input after Stop', async () => {
    const host = fakeHost();
    await mount(host);
    await publish({
      type: 'chat.attachFiles',
      files: [new File(['x'], 'notes.txt')],
      source: 'uploaded',
    });
    await publish({ type: 'chat.prompt.change', value: 'Use the selected ER design document' });
    await publish({ type: 'chat.send' });
    expect(host.session.send).toHaveBeenCalledOnce();
    expect(host.session.enqueueUserInput).toHaveBeenCalledOnce();
    expect(host.session.enqueueUserInput.mock.calls[0]![0]).toMatchObject({
      text: 'Use the selected ER design document',
      attachments: [state.attachment],
    });
    expect(state.snapshot?.prompt).toBe('');
    expect(state.snapshot?.attachments).toEqual([]);
    expect(state.snapshot?.userInputQueue?.pendingCount).toBe(1);
    expect(state.snapshot?.pendingPermissions).toHaveLength(1);
    expect(host.session.resolvePermission).not.toHaveBeenCalled();
    await publish({ type: 'chat.stop' });
    expect(host.session.interrupt).toHaveBeenCalledWith('Stopped by user.');
    expect(state.snapshot?.running).toBe(false);
    expect(state.snapshot?.userInputQueue?.pendingCount).toBe(1);
    expect(host.session.send).toHaveBeenCalledOnce();
  });
  it('keeps a failed-save draft and attachment, reuses its ID, and does not clear newer typing on a delayed acknowledgement', async () => {
    const host = fakeHost();
    await mount(host);
    const save = host.session.enqueueUserInput.getMockImplementation()!;
    host.session.enqueueUserInput.mockRejectedValueOnce(new Error('receipt lost'));
    await publish({
      type: 'chat.attachFiles',
      files: [new File(['x'], 'notes.txt')],
      source: 'uploaded',
    });
    await publish({ type: 'chat.prompt.change', value: 'Preserve this supplement' });
    await publish({ type: 'chat.send' });
    expect(state.snapshot?.prompt).toBe('Preserve this supplement');
    expect(state.snapshot?.attachments).toEqual([state.attachment]);
    expect(state.snapshot?.userInputQueue?.error).toContain('receipt lost');
    let acknowledge!: () => void;
    host.session.enqueueUserInput.mockImplementationOnce(
      (input) =>
        new Promise((resolve) => {
          acknowledge = () => resolve(save(input));
        }),
    );
    await publish({ type: 'chat.send' });
    expect(state.snapshot?.userInputQueue?.submitting).toBe(true);
    await publish({ type: 'chat.prompt.change', value: 'A newer draft' });
    await act(async () => acknowledge());
    expect(state.snapshot?.prompt).toBe('A newer draft');
    expect(state.snapshot?.attachments).toEqual([state.attachment]);
    const ids = host.session.enqueueUserInput.mock.calls.map(([input]) => input.clientMessageId);
    expect(ids[0]).toBe(ids[1]);
    expect(host.session.send).toHaveBeenCalledOnce();
    expect(state.snapshot?.pendingPermissions).toHaveLength(1);
    await publish({ type: 'chat.stop' });
  });
  it('uses the original stream applied event to update one user card without a new run', async () => {
    const host = fakeHost();
    await mount(host);
    await publish({ type: 'chat.prompt.change', value: 'Supplement to apply' });
    await publish({ type: 'chat.send' });
    const queued = host.queue[0]!;
    await act(async () =>
      host.deliver({
        type: 'user_input_status',
        ...queued,
        status: 'applied',
        appliedAt: 20,
        appliedRunId: 'same-root',
        appliedModelRequestId: 'next-model-request',
      }),
    );
    const cards = state.snapshot!.items.filter(
      (item) => item.type === 'user' && item.queuedUserInputId === queued.id,
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ queuedStatus: 'applied', appliedRunId: 'same-root' });
    expect(state.snapshot?.userInputQueue?.pendingCount).toBe(0);
    expect(host.session.send).toHaveBeenCalledOnce();
    await publish({ type: 'chat.stop' });
  });

  it('does not submit an unconfirmed supplement as a new run when Stop races its acknowledgement', async () => {
    const host = fakeHost();
    await mount(host);
    const save = host.session.enqueueUserInput.getMockImplementation()!;
    let acknowledge!: () => void;
    host.session.enqueueUserInput.mockImplementationOnce(
      (input) =>
        new Promise((resolve) => {
          acknowledge = () => resolve(save(input));
        }),
    );
    await publish({ type: 'chat.prompt.change', value: 'An in-flight supplement' });
    await publish({ type: 'chat.send' });
    await publish({ type: 'chat.stop' });
    expect(state.snapshot?.running).toBe(false);
    expect(state.snapshot?.canSend).toBe(false);
    await publish({ type: 'chat.send' });
    expect(host.session.send).toHaveBeenCalledOnce();
    await act(async () => acknowledge());
    expect(state.snapshot?.prompt).toBe('');
    expect(state.snapshot?.userInputQueue?.pendingCount).toBe(1);
    expect(host.session.send).toHaveBeenCalledOnce();
  });

  it('retries a committed supplement with the same ID after a lost receipt and Stop instead of sending it twice', async () => {
    const host = fakeHost();
    await mount(host);
    const save = host.session.enqueueUserInput.getMockImplementation()!;
    host.session.enqueueUserInput.mockImplementationOnce(async (input) => {
      await save(input);
      throw new Error('committed but receipt lost');
    });
    await publish({
      type: 'chat.attachFiles',
      files: [new File(['x'], 'notes.txt')],
      source: 'uploaded',
    });
    await publish({ type: 'chat.prompt.change', value: 'Exactly one durable supplement' });
    await publish({ type: 'chat.send' });
    expect(host.queue).toHaveLength(1);
    expect(state.snapshot?.prompt).toBe('Exactly one durable supplement');
    await publish({ type: 'chat.stop' });
    expect(state.snapshot?.running).toBe(false);
    expect(state.snapshot?.userInputQueue?.unconfirmedDraft).toBe(true);
    await publish({ type: 'chat.send' });
    expect(host.session.send).toHaveBeenCalledOnce();
    expect(host.session.enqueueUserInput).toHaveBeenCalledTimes(2);
    expect(host.session.enqueueUserInput.mock.calls[0]![0].clientMessageId).toBe(
      host.session.enqueueUserInput.mock.calls[1]![0].clientMessageId,
    );
    expect(host.queue).toHaveLength(1);
    expect(state.snapshot?.prompt).toBe('');
    expect(state.snapshot?.attachments).toEqual([]);
    expect(state.snapshot?.userInputQueue).toMatchObject({
      pendingCount: 1,
      unconfirmedDraft: false,
    });
  });
});

describe('Locode Panel preparation cancellation and demand-driven DB context', () => {
  it('stops a pending attachment prune before send and fences its late completion', async () => {
    const host = fakeHost();
    const read = deferred<{ exists: boolean; isFile: boolean }>();
    host.workspace.stat.mockReturnValueOnce(read.promise);
    await renderPanel(host);
    state.attachment = {
      type: 'file',
      name: 'notes.txt',
      uri: 'module/notes.txt',
      metadata: { source: 'workspace', path: 'module/notes.txt' },
    };
    await publish({
      type: 'chat.attachFiles',
      files: [new File(['x'], 'notes.txt')],
      source: 'uploaded',
    });
    await publish({ type: 'chat.prompt.change', value: 'Read the attached development notes' });
    await publish({ type: 'chat.send' });
    expect(host.workspace.stat).toHaveBeenCalledWith('module/notes.txt');
    expect(state.snapshot?.running).toBe(true);
    expect(host.session.send).not.toHaveBeenCalled();

    await publish({ type: 'chat.stop' });
    expect(state.snapshot?.running).toBe(false);
    expect(host.session.interrupt).toHaveBeenCalledWith('Stopped by user.');
    expect(state.snapshot?.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: 'Run stopped' })]),
    );
    await act(async () => read.resolve({ exists: true, isFile: true }));
    expect(state.snapshot?.running).toBe(false);
    expect(host.session.send).not.toHaveBeenCalled();
    expect(host.createSession).not.toHaveBeenCalled();
  });

  it.each(['resolve', 'reject'] as const)(
    'stops a pending migration read and ignores its late %s without an unhandled rejection',
    async (settlement) => {
      const host = fakeHost();
      await renderPanel(host, {}, { subagentsEnabled: true });
      const read = deferred<RuntimeMessage[]>();
      const previousReads = host.session.getMessages.mock.calls.length;
      host.session.getMessages.mockReturnValueOnce(read.promise);
      const unhandled: unknown[] = [];
      const onUnhandled = (error: unknown) => unhandled.push(error);
      process.on('unhandledRejection', onUnhandled);
      try {
        await publish({ type: 'chat.prompt.change', value: '继续' });
        await publish({ type: 'chat.send' });
        expect(host.session.getMessages).toHaveBeenCalledTimes(previousReads + 1);
        expect(state.snapshot?.running).toBe(true);
        expect(host.session.send).not.toHaveBeenCalled();

        await publish({ type: 'chat.stop' });
        expect(state.snapshot?.running).toBe(false);
        await act(async () => {
          if (settlement === 'resolve') read.resolve([]);
          else read.reject(new Error('Late read failure after Stop'));
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(unhandled).toEqual([]);
        expect(state.snapshot?.running).toBe(false);
        expect(host.session.send).not.toHaveBeenCalled();
        expect(host.createSession).not.toHaveBeenCalled();
      } finally {
        process.removeListener('unhandledRejection', onUnhandled);
      }
    },
  );

  it('initializes and sends ordinary work twice without loading DB context or its native catalogs', async () => {
    const host = fakeHost();
    host.session.send.mockImplementation(async function* () {
      yield { type: 'result', result: 'Done', isError: false } as AgentStreamEvent;
    });
    await renderPanel(host);
    expect(host.hydrateDatabaseContext).not.toHaveBeenCalled();
    for (const text of ['修改页面标题', '解释当前接口参数']) {
      await publish({ type: 'chat.prompt.change', value: text });
      await publish({ type: 'chat.send' });
      expect(state.snapshot?.running).toBe(false);
    }
    expect(host.session.send).toHaveBeenCalledTimes(2);
    expect(host.hydrateDatabaseContext).not.toHaveBeenCalled();
    expect(
      state.nativeCommand.mock.calls.filter(([command]) =>
        ['locode.database.listResources', 'locode.database.listTableDesignDocuments'].includes(
          command,
        ),
      ),
    ).toEqual([]);
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/res/'))).toEqual(
      [],
    );
    expect(state.snapshot?.currentSessionId).toBe('original-session');
    expect(host.createSession).not.toHaveBeenCalled();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function fakeHost(engineId: 'claude' | 'pi' = 'claude') {
  const queue: QueuedUserInput[] = [];
  let release: ((event: AgentStreamEvent | undefined) => void) | undefined;
  let stopped = false;
  const session = {
    id: 'original-session',
    engineId,
    dispose: vi.fn(async () => {}),
    send: vi.fn<(input?: unknown) => AsyncGenerator<AgentStreamEvent>>(async function* () {
      yield {
        type: 'permission_request',
        requestId: 'original-permission',
        toolName: 'Write',
        input: {},
        message: 'Keep this permission pending',
      } as AgentStreamEvent;
      while (!stopped) {
        const event = await new Promise<AgentStreamEvent | undefined>((resolve) => {
          release = resolve;
        });
        if (event) yield event;
      }
      yield {
        type: 'result',
        result: '',
        isError: true,
        errors: [engineId === 'pi' ? 'PI_ABORTED' : 'Stopped by user.'],
        stopReason: 'error',
      } as AgentStreamEvent;
    }),
    enqueueUserInput: vi.fn(async (input: EnqueueUserInput): Promise<QueuedUserInput> => {
      const existing = queue.find((entry) => entry.id === input.clientMessageId);
      if (existing) return existing;
      const entry: QueuedUserInput = {
        id: input.clientMessageId,
        sessionId: 'original-session',
        engineId,
        status: 'queued',
        queuedAt: Date.now(),
        message: {
          id: `queued_user_${input.clientMessageId}`,
          role: 'user',
          content: input.text,
          createdAt: input.createdAt,
          metadata: {
            runtime: 'queued_user_input',
            queuedUserInputId: input.clientMessageId,
            attachments: input.attachments as RuntimeAttachment[],
          },
        },
      };
      queue.push(entry);
      return entry;
    }),
    listUserInputQueue: vi.fn(async () => queue),
    interrupt: vi.fn(() => {
      stopped = true;
      release?.(undefined);
    }),
    resolvePermission: vi.fn(),
    getMessages: vi.fn(async (): Promise<RuntimeMessage[]> => []),
    listSubagents: () => [],
    subscribeSubagents: () => () => {},
  };
  return {
    projectId: 'app',
    userCode: 'alice',
    provider: 'openai',
    model: 'fixture',
    engineId,
    workspace: {
      cwd: () => '/workspace',
      listFiles: vi.fn(async () => []),
      stat: vi.fn(async () => ({ exists: true, isFile: true })),
    },
    hydrateDatabaseContext: vi.fn(async () => undefined),
    session,
    queue,
    deliver: (event: AgentStreamEvent) => {
      if (event.type === 'user_input_status') {
        const index = queue.findIndex((entry) => entry.id === event.id);
        if (index >= 0) queue[index] = event;
      }
      release?.(event);
    },
    runtime: { capabilities: {}, dispose: vi.fn(async () => {}) },
    dispose: vi.fn(async () => {}),
    createSession: vi.fn(),
    db: {
      sessions: { toArray: async () => [], get: async () => undefined },
      aiRequestLogs: { where: () => ({ equals: () => ({ toArray: async () => [] }) }) },
    },
    subagentStore: { list: async () => [] },
    traceRecorder: {
      emit: async () => {},
      flush: async () => {},
      listRuns: async () => [],
      getMirrorStatus: () => ({}),
      getServerBuildId: () => undefined,
    },
    runtimeIdentity: {
      clientBuildId: 'fixture',
      hostInstanceId: 'fixture',
      toolRegistryFingerprint: 'fixture',
      pageWorkflowProtocolVersion: 'fixture',
    },
  };
}
