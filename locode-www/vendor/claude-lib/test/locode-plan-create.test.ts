import { describe, expect, it, vi } from 'vitest';
import type {
  AgentStreamEvent,
  PermissionDecision,
  RuntimeTool,
  ToolExecutionContext,
} from '../packages/core/src/browser.js';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import {
  createLocodePlanCreationTools,
  LOCODE_PLAN_HOST_CREATE_TOOL_NAME,
} from '../packages/locode-bridge/src/locodePlanCreationTools.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';

const input = {
  path: 'docs/development.md',
  source: '# Development\n\n### T01 Review',
  expectedAbsent: true as const,
};

describe('explicit Locode Markdown plan creation', () => {
  it('uses the typed create capability and independently reads the same native ID', async () => {
    const f = fixture();
    const { result, events } = await execute(f.tool, input, f.context);
    expect(result.isError).not.toBe(true);
    expect(result.data).toMatchObject({
      created: true,
      saved: true,
      docType: 'plan',
      path: input.path,
    });
    const id = (result.data as { documentId: string }).documentId;
    expect(f.createFile).toHaveBeenCalledOnce();
    expect(f.createFile.mock.calls[0]?.[5]).toMatchObject({
      id,
      docType: 'plan',
      expectedPathAbsent: true,
    });
    expect(f.readPlanDocument).toHaveBeenCalledWith(id);
    expect(f.permission).toHaveBeenCalledWith(
      expect.objectContaining({
        toolName: LOCODE_PLAN_HOST_CREATE_TOOL_NAME,
        input,
      }),
    );
    expect(
      events.some(
        (event) =>
          event.type === 'file_write_applied' &&
          event.filePath === '/workspace/docs/development.md',
      ),
    ).toBe(true);
    expect(f.release).toHaveBeenCalledOnce();
    expect(f.flushPendingChanges).not.toHaveBeenCalled();
    expect(f.writeFile).not.toHaveBeenCalled();
    expect(f.sources.get('unrelated')).toBe('UNSAVED OTHER DRAFT');
  });

  it('does not alter ordinary Write defaults or the separate design-mode path', async () => {
    const f = fixture();
    f.workspace.setPlanDocumentPath('/workspace/docs/design.md');
    await f.workspace.createPlanDocument(input);
    await f.workspace.writeTextAtomic('/workspace/docs/notes.md', '# Notes', {
      expectedExists: false,
    });
    expect(f.createFile.mock.calls.at(-1)?.[5]).not.toHaveProperty('docType');
    await f.workspace.writeTextAtomic('/workspace/docs/design.md', '# Design', {
      expectedExists: false,
    });
    expect(f.createFile.mock.calls.at(-1)?.[5]).toMatchObject({ docType: 'plan' });
  });

  it('rejects existing requirement paths without retyping, overwriting or allocating another identity', async () => {
    const f = fixture();
    const value = { ...input, path: 'docs/unrelated.md' };
    const { result } = await execute(f.tool, value, f.context);
    expect(result.errorCode).toBe('PLAN_CREATE_EXISTS');
    expect(f.createFile).not.toHaveBeenCalled();
    expect(f.permission).not.toHaveBeenCalled();
    expect(f.nodes.get('unrelated')?.docType).toBe('requirement');
    expect(f.sources.get('unrelated')).toBe('UNSAVED OTHER DRAFT');
    await expect(f.workspace.createPlanDocument(value)).rejects.toThrow('existence changed');
    expect(f.createFile).not.toHaveBeenCalled();
  });

  it('rechecks absence after the permission wait and preserves the intervening document', async () => {
    const f = fixture();
    const execution = f.tool.execute(input, f.context);
    expect((await execution.next()).value).toMatchObject({ type: 'permission_request' });
    f.addFile('human', '/docs/development.md', '# Human draft', 'requirement');
    const result = await drain(execution);
    expect(result.result.isError).toBe(true);
    expect(f.createFile).not.toHaveBeenCalled();
    expect(f.sources.get('human')).toBe('# Human draft');
    expect(f.writeFile).not.toHaveBeenCalled();
  });

  it('refuses repeat creation after pending synchronization and retains the original ID', async () => {
    const f = fixture();
    f.readPlanDocument.mockRejectedValue(
      new Error('Original synchronization operation is unknown.'),
    );
    const first = await execute(f.tool, input, f.context);
    expect(first.result.errorCode).toBe('PLAN_CREATE_PENDING_SYNC');
    expect(first.result.data).toMatchObject({
      created: true,
      saved: false,
      synchronization: 'pending',
    });
    const id = (first.result.data as { documentId: string }).documentId;
    expect(JSON.parse(first.result.content)).toMatchObject({
      documentId: id,
      created: true,
      saved: false,
      synchronization: 'pending',
    });
    expect(f.readPlanDocument.mock.calls.every(([readId]) => readId === id)).toBe(true);
    expect(f.readPlanDocument).toHaveBeenCalledTimes(3);
    const second = await execute(f.tool, input, f.context);
    expect(second.result.errorCode).toBe('PLAN_CREATE_EXISTS');
    expect(f.createFile).toHaveBeenCalledOnce();
    expect(f.nodes.has(id)).toBe(true);
    expect(f.flushPendingChanges).not.toHaveBeenCalled();
    expect(f.writeFile).not.toHaveBeenCalled();
  });

  it('waits only with reads when the original automatic synchronization is in flight', async () => {
    const f = fixture();
    f.readPlanDocument.mockRejectedValueOnce(new Error('Plan not yet visible.'));
    const { result } = await execute(f.tool, input, f.context);
    expect(result.data).toMatchObject({ saved: true });
    expect(f.readPlanDocument).toHaveBeenCalledTimes(2);
    expect(f.createFile).toHaveBeenCalledOnce();
    expect(f.flushPendingChanges).not.toHaveBeenCalled();
  });

  it('keeps the locally allocated ID if Outbox setup fails after the node is persisted', async () => {
    const f = fixture();
    f.failAfterCreate = true;
    f.readPlanDocument.mockRejectedValue(new Error('Original operation needs recovery.'));
    const { result } = await execute(f.tool, input, f.context);
    expect(result.errorCode).toBe('PLAN_CREATE_PENDING_SYNC');
    const id = (result.data as { documentId: string }).documentId;
    expect(f.nodes.get(id)?.docType).toBe('plan');
    expect(f.sources.get(id)).toBe(input.source);
    expect(f.createFile).toHaveBeenCalledOnce();
    expect(f.flushPendingChanges).not.toHaveBeenCalled();
  });

  it('reports a changed native source as conflict without rewriting either document', async () => {
    const f = fixture();
    f.readPlanDocument.mockImplementation(async (id: string) => ({
      ...record(id),
      snapshot: { ...record(id).snapshot, source: '# Changed by another editor' },
    }));
    const { result } = await execute(f.tool, input, f.context);
    expect(result.errorCode).toBe('PLAN_CREATE_READBACK_CONFLICT');
    expect(result.data).toMatchObject({ created: true, saved: false });
    expect(JSON.parse(result.content)).toMatchObject({
      documentId: expect.any(String),
      created: true,
      saved: false,
      path: input.path,
    });
    expect(f.readPlanDocument).toHaveBeenCalledOnce();
    expect(f.writeFile).not.toHaveBeenCalled();
  });

  it('persists the approved modified content without changing the requested path', async () => {
    const f = fixture();
    const source = '# Reviewed development plan';
    f.decision = {
      behavior: 'allow_with_modified_content',
      filePath: input.path,
      oldContent: '',
      newContent: source,
    };
    f.readPlanDocument.mockImplementation(async (id: string) => ({
      ...record(id),
      snapshot: { ...record(id).snapshot, source },
    }));
    const { result } = await execute(f.tool, input, f.context);
    const id = (result.data as { documentId: string }).documentId;
    expect(result.data).toMatchObject({ saved: true, path: input.path });
    expect(f.sources.get(id)).toBe(source);
    expect(f.createFile).toHaveBeenCalledOnce();
  });

  it('rejects permission input that changes the path or the absence precondition', async () => {
    const f = fixture();
    f.decision = { behavior: 'allow', updatedInput: { ...input, path: 'other.md' } };
    expect((await execute(f.tool, input, f.context)).result.errorCode).toBe(
      'PLAN_CREATE_INPUT_INVALID',
    );
    f.decision = { behavior: 'allow', updatedInput: { ...input, expectedAbsent: false } };
    expect((await execute(f.tool, input, f.context)).result.errorCode).toBe(
      'PLAN_CREATE_INPUT_INVALID',
    );
    expect(f.createFile).not.toHaveBeenCalled();
  });

  it('atomically admits one of two concurrent creations at the same path', async () => {
    const f = fixture();
    const results = await Promise.allSettled([
      f.workspace.createPlanDocument(input),
      f.workspace.createPlanDocument(input),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(f.createFile).toHaveBeenCalledOnce();
    expect(
      [...f.nodes.values()].filter((node) => node.path === '/docs/development.md'),
    ).toHaveLength(1);
  });

  it.each(['denied', 'child', 'aborted'])(
    'does not create a plan for a %s execution',
    async (mode) => {
      const f = fixture();
      if (mode === 'denied') f.decision = { behavior: 'deny' };
      if (mode === 'child') f.context.agentId = 'child';
      if (mode === 'aborted') f.controller.abort();
      const { result } = await execute(f.tool, input, f.context);
      expect(result.isError).toBe(true);
      expect(f.createFile).not.toHaveBeenCalled();
    },
  );

  it.each([
    '../plan.md',
    '/workspace/plan.md',
    'docs/../plan.md',
    'docs//plan.md',
    'https://example.test/plan.md',
    'docs/plan.json',
  ])('rejects invalid creation path %s before authorization', async (path) => {
    const f = fixture();
    const { result } = await execute(f.tool, { ...input, path }, f.context);
    expect(result.errorCode).toBe('PLAN_CREATE_INPUT_INVALID');
    expect(f.permission).not.toHaveBeenCalled();
    expect(f.createFile).not.toHaveBeenCalled();
  });

  it('supports a real project directory named workspace without stripping it', async () => {
    const f = fixture();
    const value = { ...input, path: 'workspace/plan.md' };
    f.readPlanDocument.mockImplementation(async (id: string) => record(id, value.path));
    const { result } = await execute(f.tool, value, f.context);
    expect(result.data).toMatchObject({ path: 'workspace/plan.md', saved: true });
    expect([...f.nodes.values()].some((node) => node.path === '/workspace/plan.md')).toBe(true);
  });

  it('is discoverable through the shared assistant registry and unavailable without both host capabilities', async () => {
    const bridge = await import('../packages/locode-bridge/src/index.js');
    expect(bridge.LOCODE_PLAN_HOST_CREATE_TOOL_NAME).toBe(LOCODE_PLAN_HOST_CREATE_TOOL_NAME);
    expect(bridge.createLocodePlanCreationTools).toBe(createLocodePlanCreationTools);
    const f = fixture();
    const service = { readBusinessProgressRecord: f.readPlanDocument } as never;
    const registry = createLocodeRuntimeToolRegistry({
      createPlanDocument: f.workspace.createPlanDocument,
      locodeArtifactService: service,
    });
    const tool = registry
      .createTools({ planMode: { enabled: false } } as never)
      .find((entry) => entry.name === LOCODE_PLAN_HOST_CREATE_TOOL_NAME);
    expect(tool?.deferLoading).toBe(true);
    expect(tool?.searchTerms).toContain('研发计划');
    expect(
      createLocodePlanCreationTools({ createPlanDocument: f.workspace.createPlanDocument }),
    ).toEqual([]);
    expect(createLocodePlanCreationTools({ readPlanDocument: f.readPlanDocument })).toEqual([]);
    const design = createLocodeRuntimeToolRegistry({
      createPlanDocument: f.workspace.createPlanDocument,
      locodeArtifactService: service,
      chatMode: 'design',
    });
    expect(
      design
        .createTools({ planMode: { enabled: true } } as never)
        .some((entry) => entry.name === LOCODE_PLAN_HOST_CREATE_TOOL_NAME),
    ).toBe(false);
  });
});

function record(id: string, path = input.path) {
  return {
    snapshot: {
      identity: {
        applicationId: 'app',
        planDocId: id,
        generation: '1',
        nodeRevision: '2',
        contentRevision: '3',
      },
      name: 'development',
      path,
      source: input.source,
    },
    digest: 'a'.repeat(64),
    plan: { context: '', tasks: [], diagnostics: [] },
  };
}

function fixture() {
  type Node = {
    id: string;
    name: string;
    type: 'file' | 'directory';
    path: string;
    parentId: string | null;
    fileType?: string;
    docType?: string;
    createdAt: number;
    updatedAt: number;
  };
  const nodes = new Map<string, Node>();
  const sources = new Map<string, string>();
  const addFile = (id: string, path: string, source: string, docType: string) => {
    nodes.set(id, {
      id,
      path,
      name: path.split('/').at(-1)!.replace(/\.md$/, ''),
      parentId: 'docs',
      type: 'file',
      fileType: 'md',
      docType,
      createdAt: 1,
      updatedAt: 1,
    });
    sources.set(id, source);
  };
  nodes.set('docs', {
    id: 'docs',
    name: 'docs',
    path: '/docs',
    parentId: null,
    type: 'directory',
    createdAt: 1,
    updatedAt: 1,
  });
  addFile('unrelated', '/docs/unrelated.md', 'UNSAVED OTHER DRAFT', 'requirement');
  const flushPendingChanges = vi.fn(async () => {
    throw new Error('Must never flush unrelated drafts.');
  });
  const writeFile = vi.fn();
  const createFile = vi.fn(
    async (
      _app: string,
      parentId: string | null,
      name: string,
      fileType: string,
      source: string,
      options: { id?: string; docType?: string; expectedPathAbsent?: boolean },
    ) => {
      const path = `${parentId ? nodes.get(parentId)!.path : ''}/${name}.${fileType}`;
      if (options.expectedPathAbsent && [...nodes.values()].some((node) => node.path === path))
        throw new Error('Atomic path conflict');
      const id = options.id ?? crypto.randomUUID();
      addFile(id, path, source, options.docType ?? 'requirement');
      nodes.get(id)!.parentId = parentId;
      if (f.failAfterCreate) throw new Error('Outbox setup failed after local persistence.');
      return nodes.get(id)!;
    },
  );
  const vfs = {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => [...nodes.values()]),
    readFile: vi.fn(async (_app: string, id: string) => sources.get(id)),
    createFile,
    writeFile,
    flushPendingChanges,
    createDirectory: vi.fn(
      async (_app: string, parentId: string | null, name: string, options: { id: string }) => {
        const node: Node = {
          id: options.id,
          name,
          path: `${parentId ? nodes.get(parentId)!.path : ''}/${name}`,
          parentId,
          type: 'directory',
          createdAt: 1,
          updatedAt: 1,
        };
        nodes.set(node.id, node);
        return node;
      },
    ),
  };
  const workspace = createLocodeWorkspaceAdapter({ projectId: 'app', vfs: vfs as never });
  const readPlanDocument = vi.fn(async (id: string) => record(id));
  const controller = new AbortController();
  const permission = vi.fn();
  const release = vi.fn();
  const f = {
    nodes,
    sources,
    addFile,
    workspace,
    createFile,
    writeFile,
    flushPendingChanges,
    readPlanDocument,
    permission,
    release,
    controller,
    failAfterCreate: false,
    decision: { behavior: 'allow' } as PermissionDecision,
    context: undefined as unknown as ToolExecutionContext,
    tool: undefined as unknown as RuntimeTool,
  };
  f.context = {
    toolUseId: 'create-plan-1',
    acquireWorkspaceWriter: vi.fn(async () => release),
    services: {
      workspace,
      sessionId: 'session',
      abortSignal: controller.signal,
      permissionChannel: {
        async *request(request: unknown) {
          permission(request);
          yield { type: 'permission_request', ...(request as object) } as AgentStreamEvent;
          return f.decision;
        },
      },
    },
  } as unknown as ToolExecutionContext;
  f.tool = createLocodePlanCreationTools({
    createPlanDocument: workspace.createPlanDocument,
    readPlanDocument,
  })[0]!;
  return f;
}

async function execute(tool: RuntimeTool, value: unknown, context: ToolExecutionContext) {
  return drain(tool.execute(value, context));
}

async function drain(execution: ReturnType<RuntimeTool['execute']>) {
  const events: AgentStreamEvent[] = [];
  while (true) {
    const step = await execution.next();
    if (step.done) return { events, result: step.value };
    events.push(step.value);
  }
}
