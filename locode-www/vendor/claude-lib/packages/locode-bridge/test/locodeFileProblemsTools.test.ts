import assert from 'node:assert/strict';
import test from 'node:test';
import type { RuntimeTool, ToolExecutionContext } from '@local/claude-code-agent-runtime/browser';
import type { FSNodeMetadata, VirtualFileSystemAdapter } from '@shenbi/editor-core';
import type { FileProblemsPage, ReadFileProblemsRequest } from '@shenbi/editor-plugin-api';
import { createScopedWorkspaceAdapter } from '../../core/src/runtime/scopedWorkspace.js';
import { createToolSearchTool } from '../../core/src/tools/toolSearch.js';
import { admitRuntimeToolCall } from '../../core/src/tools/toolInputAdmission.js';
import {
  createLocodeFileProblemsTools,
  LOCODE_FILE_PROBLEMS_TOOL_NAME,
  type LocodeFileProblemsReader,
} from '../src/locodeFileProblemsTools.js';
import { createLocodeWorkspaceAdapter } from '../src/locodeWorkspaceAdapter.js';
import { createLocodeRuntimeToolRegistry } from '../src/runtimeHost.js';

function fixture() {
  const nodes: FSNodeMetadata[] = [
    {
      id: 'folder-node',
      name: 'folder',
      path: '/folder',
      parentId: null,
      type: 'directory',
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'actual-node-id',
      name: 'report',
      path: '/folder/report.arbitrary',
      parentId: 'folder-node',
      type: 'file',
      fileType: 'api',
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  const workspace = createLocodeWorkspaceAdapter({
    projectId: 'application',
    vfs: {
      initialize: async () => {},
      getSnapshot: async () => ({ nodes }),
      readFile: async () => {
        throw new Error('Problems must come from the host report, not persisted JSON.');
      },
    } as unknown as VirtualFileSystemAdapter,
  });
  const controller = new AbortController();
  const context = {
    toolUseId: 'problems-read',
    services: {
      workspace,
      abortSignal: controller.signal,
      permissionChannel: {
        async *request() {
          assert.fail('Reading problems must not request write permission.');
          yield;
        },
      },
    },
  } as unknown as ToolExecutionContext;
  return { workspace, controller, context };
}

function report(overrides: Partial<FileProblemsPage> = {}): FileProblemsPage {
  return {
    file: { id: 'actual-node-id', path: 'folder/report.arbitrary', type: 'api', name: 'report' },
    source: 'working',
    status: 'ready',
    reportVersion: 'working:revision-7',
    issues: [
      {
        code: 'gateway.required',
        level: 'error',
        messageKey: 'validation.gateway.required',
        message: 'Host formatted message',
        target: { path: '/nodes/0/config/value', nodeId: 'duplicate-id', fieldKey: 'value' },
        origin: { fileId: 'related-artifact', path: 'other/file.json' },
      },
    ],
    total: 1,
    offset: 0,
    hasMore: false,
    complete: true,
    opened: true,
    activated: false,
    ...overrides,
  };
}

async function run(tool: RuntimeTool, input: unknown, context: ToolExecutionContext) {
  const iterator = tool.execute(input, context);
  const result = await iterator.next();
  assert.equal(result.done, true, 'read-only problems must not yield permissions or writes');
  if (!result.done) throw new Error('Unexpected tool event');
  return result.value;
}

test('problems resolve the real file node without suffix inference or persisted content reads', async () => {
  const state = fixture();
  const page = report();
  const requests: ReadFileProblemsRequest[] = [];
  const [tool] = createLocodeFileProblemsTools({
    readFileProblems: async (request) => {
      requests.push(request);
      return page;
    },
  });
  for (const path of ['folder/report.arbitrary', '/workspace/folder/report.arbitrary']) {
    const result = await run(tool!, { path }, state.context);
    assert.equal(result.data, page);
    assert.deepEqual(JSON.parse(result.content), page);
    assert.equal(result.isError, undefined);
  }
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.fileId, 'actual-node-id');
  assert.equal(requests[0]?.signal, state.controller.signal);
  state.workspace.dispose();
});

test('pagination, changed-report and domain freshness are forwarded without declaring success', async () => {
  const state = fixture();
  const requests: ReadFileProblemsRequest[] = [];
  let current = report({ total: 2, hasMore: true, nextOffset: 1, complete: false });
  const [tool] = createLocodeFileProblemsTools({
    readFileProblems: async (request) => {
      requests.push(request);
      return current;
    },
  });
  assert.equal(
    (await run(tool!, { path: 'folder/report.arbitrary', limit: 1 }, state.context)).data,
    current,
  );
  current = report({ offset: 1 });
  assert.equal(
    (
      await run(
        tool!,
        {
          path: 'folder/report.arbitrary',
          offset: 1,
          limit: 1,
          reportVersion: 'working:revision-7',
        },
        state.context,
      )
    ).data,
    current,
  );
  assert.equal(requests[1]?.offset, 1);
  assert.equal(requests[1]?.limit, 1);
  assert.equal(requests[1]?.reportVersion, 'working:revision-7');
  for (const status of ['checking', 'incomplete', 'failed', 'stale'] as const) {
    current = report({
      status,
      source: 'saved',
      complete: false,
      issues: [],
      reportVersion: 'saved:revision-8',
      details: { body: { status: 'ready' }, artifacts: { status: 'failed' } },
    });
    const result = await run(tool!, { path: 'folder/report.arbitrary' }, state.context);
    assert.equal(result.data, current);
    assert.deepEqual(JSON.parse(result.content), current);
    assert.equal(
      result.isError,
      undefined,
      'domain report status is preserved separately from transport',
    );
  }
  state.workspace.dispose();
});

test('missing files, directories and invalid paths never call the report reader', async () => {
  const state = fixture();
  const [tool] = createLocodeFileProblemsTools({
    readFileProblems: async () => assert.fail('Invalid targets must not reach the host'),
  });
  for (const path of ['folder', 'missing.json', '/workspace']) {
    const result = await run(tool!, { path }, state.context);
    assert.equal(result.isError, true);
    assert.equal(result.errorCode, 'FILE_PROBLEMS_NOT_FOUND');
  }
  for (const input of [
    {},
    { path: '../report.json' },
    { path: '/workspace/../report.json' },
    { path: 'C:\\report.json' },
    { path: 'folder/report.arbitrary', offset: -1 },
    { path: 'folder/report.arbitrary', offset: 0.5 },
    { path: 'folder/report.arbitrary', limit: 0 },
    { path: 'folder/report.arbitrary', reportVersion: '' },
    { path: 'folder/report.arbitrary', fileId: 'body-id' },
  ]) {
    const result = await run(tool!, input, state.context);
    assert.equal(result.isError, true);
    assert.equal(result.errorCode, 'FILE_PROBLEMS_INPUT_INVALID');
  }
  state.workspace.dispose();
});

test('continuation without the original reportVersion fails before resolving the file or calling the host', async () => {
  const state = fixture();
  const context: ToolExecutionContext = {
    ...state.context,
    services: {
      ...state.context.services,
      workspace: {
        ...state.context.services.workspace,
        resolveFileIdentity: async () => assert.fail('Invalid input must not resolve a file'),
      },
    },
  };
  const [tool] = createLocodeFileProblemsTools({
    readFileProblems: async () => assert.fail('Invalid input must not reach the host'),
  });
  const result = await run(tool!, { path: 'folder/report.arbitrary', offset: 1 }, context);
  assert.equal(result.errorCode, 'FILE_PROBLEMS_INPUT_INVALID');
  assert.match(result.content, /reportVersion/);
  state.workspace.dispose();
});

test('the public problems contract admits initial reads and requires reportVersion on continuations', () => {
  const [tool] = createLocodeFileProblemsTools({});
  assert.ok(tool);
  const call = (input: unknown) => ({ id: 'read-problems', name: tool.name, input });
  for (const input of [
    { path: 'folder/report.arbitrary' },
    { path: 'folder/report.arbitrary', offset: 0 },
    { path: 'folder/report.arbitrary', offset: 1, reportVersion: 'working:revision-7' },
  ]) {
    assert.doesNotThrow(() => admitRuntimeToolCall(call(input), [tool]));
  }
  assert.throws(
    () => admitRuntimeToolCall(call({ path: 'folder/report.arbitrary', offset: 1 }), [tool]),
    /reportVersion/,
  );
  assert.match(tool.description, /offset > 0.*reportVersion/);
});

test('unavailable capability, host failure and cancellation are explicit read failures', async () => {
  const state = fixture();
  const [unavailable] = createLocodeFileProblemsTools({});
  assert.equal(
    (await run(unavailable!, { path: 'folder/report.arbitrary' }, state.context)).errorCode,
    'FILE_PROBLEMS_UNAVAILABLE',
  );
  const [plainWorkspace] = createLocodeFileProblemsTools({
    readFileProblems: async () => report(),
  });
  const unsupportedContext = {
    services: { workspace: {} },
  } as unknown as ToolExecutionContext;
  assert.equal(
    (await run(plainWorkspace!, { path: 'folder/report.arbitrary' }, unsupportedContext)).errorCode,
    'FILE_PROBLEMS_UNAVAILABLE',
  );
  const reader: LocodeFileProblemsReader = async () => {
    throw new Error('Host report failed');
  };
  const [failed] = createLocodeFileProblemsTools({ readFileProblems: reader });
  const failure = await run(failed!, { path: 'folder/report.arbitrary' }, state.context);
  assert.equal(failure.errorCode, 'FILE_PROBLEMS_READ_FAILED');
  assert.match(failure.content, /Host report failed/);
  state.controller.abort(new Error('Stopped'));
  const [aborted] = createLocodeFileProblemsTools({
    readFileProblems: async () => assert.fail('Aborted reads must not reach the host'),
  });
  const cancelled = await run(aborted!, { path: 'folder/report.arbitrary' }, state.context);
  assert.equal(cancelled.errorCode, 'FILE_PROBLEMS_READ_FAILED');
  assert.match(cancelled.content, /Stopped/);
  state.workspace.dispose();
});

test('the shared registry exposes problems without artifactService in both modes and Chinese discovery', async () => {
  for (const chatMode of ['assistant', 'design'] as const) {
    const tools = createLocodeRuntimeToolRegistry({
      chatMode,
      readFileProblems: async () => report(),
    }).createTools({ planMode: { enabled: false } } as never);
    const tool = tools.find((item) => item.name === LOCODE_FILE_PROBLEMS_TOOL_NAME);
    assert.ok(tool);
    assert.equal(tool.deferLoading, true);
    assert.deepEqual(tool.effects, { workspace: 'read', external: 'read' });
    for (const query of ['问题', '全部问题', '校验', '报错', '页面接口流程表结构本体']) {
      const active = new Set<string>();
      const search = createToolSearchTool({
        tools: () => tools,
        isActive: (item) => active.has(item.name),
        activate: (names) => names.forEach((name) => active.add(name)),
      });
      await run(search, { query }, {} as ToolExecutionContext);
      assert.equal(active.has(LOCODE_FILE_PROBLEMS_TOOL_NAME), true, `${chatMode}: ${query}`);
    }
  }
});

test('scoped analysis and verification workspaces retain native problem identity without write access', async () => {
  const state = fixture();
  let reads = 0;
  const [tool] = createLocodeFileProblemsTools({
    readFileProblems: async () => {
      reads++;
      return report();
    },
  });
  const scoped = await createScopedWorkspaceAdapter(
    state.workspace,
    state.workspace.cwd(),
    'read',
    [],
    state.controller.signal,
  );
  assert.notEqual(scoped.writeTextAtomic, state.workspace.writeTextAtomic);
  const context = { ...state.context, services: { ...state.context.services, workspace: scoped } };
  const result = await run(tool!, { path: 'folder/report.arbitrary' }, context);
  assert.equal(result.isError, undefined);
  assert.equal(reads, 1);
  await assert.rejects(
    scoped.writeTextAtomic('/workspace/folder/report.arbitrary', '{}', {}),
    /Read-only sub-agent/,
  );
  assert.equal(reads, 1);
  state.workspace.dispose();
});
