import type {
  AgentStreamEvent,
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  WorkspaceAdapter,
  WorkspaceTextFile,
} from '../packages/core/src/browser.js';
import { admitRuntimeToolCall } from '../packages/core/src/browser.js';
import { SubagentCoordinator } from '../packages/core/src/runtime/SubagentCoordinator.js';
import { describe, expect, it, vi } from 'vitest';
import { validateDocument } from '../../../packages/schema/validation';
import {
  LOCODE_PAGE_WRITER_AGENT,
  createLocodePageWriterAgentProvider,
} from '../packages/locode-bridge/src/locodePageWriterAgent.js';
import {
  LOCODE_PAGE_CONTEXT_TOOL_NAME,
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
  LOCODE_PAGE_READ_TARGET_TOOL_NAME,
  LOCODE_PAGE_SUBMIT_TOOL_NAME,
  createLocodePageRuntimeToolFactory,
  type LocodePageWorkOrder,
} from '../packages/locode-bridge/src/locodePageRuntimeTools.js';

describe('Locode page writer agent', () => {
  it('returns a bounded original child report without turning incomplete output into accepted delivery', async () => {
    const coordinator = new SubagentCoordinator();
    const summary = 'Original child finding. '.repeat(1400);
    const handle = coordinator.start(
      {
        traceId: 'trace',
        rootRunId: 'root',
        agentType: LOCODE_PAGE_WRITER_AGENT,
        description: 'Page candidate',
        prompt: 'Report.',
        cwd: '/workspace',
        agentBudget: { maxTurns: 16, maxRunMs: 600_000 },
      },
      async () => ({
        status: 'incomplete',
        summary,
        errorCode: 'AGENT_MAX_TURNS',
        stopReason: 'max_turns',
        filesChanged: ['/workspace/page.page.json'],
        blockers: ['Native acceptance unverified.'],
      }),
    );
    await handle.completion;
    const delegate = createLocodePageRuntimeToolFactory()
      .createTools(undefined)
      .find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const response = await runTool(
      delegate,
      { work_order: pageWorkOrder(), run_in_background: false },
      {
        subagents: coordinator,
        runSubagent: async function* () {
          yield {
            type: 'subagent_start',
            runId: handle.run.runId,
            agentId: handle.run.agentId,
            agentType: LOCODE_PAGE_WRITER_AGENT,
          };
          yield {
            type: 'subagent_result',
            runId: handle.run.runId,
            agentId: handle.run.agentId,
            result: summary,
            state: 'incomplete',
            errorCode: 'AGENT_MAX_TURNS',
          };
          return summary;
        },
      },
    );
    expect(response).toMatchObject({
      isError: true,
      data: {
        status: 'failed',
        subagent: {
          status: 'incomplete',
          errorCode: 'AGENT_MAX_TURNS',
          stopReason: 'max_turns',
          budget: { maxTurns: 16, maxRunMs: 600_000 },
          summaryTruncated: true,
          filesChanged: ['/workspace/page.page.json'],
          blockers: ['Native acceptance unverified.'],
        },
      },
    });
    expect(response.content.length).toBeLessThanOrEqual(16_000);
    expect(response.content).toContain('AgentWait');
    expect(coordinator.list()[0]?.result?.summary).toBe(summary);
  });

  it.each(['completed', 'canceled', 'interrupted'] as const)(
    'releases a background binding on its real %s event',
    async (state) => {
      const tools = createLocodePageRuntimeToolFactory().createTools(undefined);
      const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
      const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
      let notify: Parameters<NonNullable<ToolExecutionContext['subagents']>['subscribe']>[0];
      const unsubscribe = vi.fn();
      await runTool(
        delegate,
        { work_order: pageWorkOrder(), run_in_background: true },
        {
          subagents: {
            list: () => [],
            subscribe(listener) {
              notify = listener;
              return unsubscribe;
            },
          } as ToolExecutionContext['subagents'],
        },
      );
      expect(submit.isAvailable?.({ agentId: 'child-1' })).toBe(true);
      notify!({
        run: { agentId: 'child-1', completedAt: new Date().toISOString(), state } as never,
      });
      expect(submit.isAvailable?.({ agentId: 'child-1' })).toBe(false);
      expect(unsubscribe).toHaveBeenCalledOnce();
    },
  );

  it('releases the binding when the delegate is canceled', async () => {
    const abort = new AbortController();
    const tools = createLocodePageRuntimeToolFactory().createTools(undefined);
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: pageWorkOrder(), run_in_background: true },
      { abortSignal: abort.signal },
    );
    expect(submit.isAvailable?.({ agentId: 'child-1' })).toBe(true);
    abort.abort();
    expect(submit.isAvailable?.({ agentId: 'child-1' })).toBe(false);
  });

  it('limits submit admission to the object envelope and bound identity', () => {
    const submit = createLocodePageRuntimeToolFactory()
      .createTools(undefined)
      .find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const pageSchema = submit.inputSchema.properties!.page as {
      properties: Record<string, unknown>;
      required: string[];
      additionalProperties: boolean;
    };
    expect(Object.keys(pageSchema.properties).sort()).toEqual(['id', 'moduleId', 'name', 'type']);
    expect(pageSchema.required).toEqual(['id', 'name', 'moduleId', 'type']);
    expect(pageSchema.additionalProperties).toBe(true);
  });

  it('registers an object-submission page writer without arbitrary research or external writes', async () => {
    const provider = createLocodePageWriterAgentProvider({
      async listAgents() {
        return [];
      },
    });
    const agents = await provider.listAgents({ cwd: '/workspace', workspace: {} as never });
    const writer = agents.find((agent) => agent.name === LOCODE_PAGE_WRITER_AGENT);

    expect(writer).toMatchObject({
      access: 'write',
      maxTurns: 16,
      maxRunMs: 600_000,
      thinking: { effort: 'medium' },
    });
    expect(writer?.tools).toContain(LOCODE_PAGE_SUBMIT_TOOL_NAME);
    expect(writer?.tools).toContain('Skill');
    expect(writer?.tools).toContain('mcp__locode_page__validate');
    expect(writer?.tools).toContain('mcp__locode_page__diff');
    expect(writer?.tools).not.toContain('Write');
    expect(writer?.tools).not.toContain('Read');
    expect(writer?.tools).toContain(LOCODE_PAGE_READ_TARGET_TOOL_NAME);
    expect(writer?.tools).not.toContain('ReadMcpResource');
    expect(writer?.tools).toContain('ReadSkillResource');
    expect(writer?.tools).not.toContain('mcp__locode_artifact__stage');
    expect(writer?.tools).not.toContain('mcp__locode_artifact__commit');
  });

  it('delegates with the Mini skill resource provider without an MCP service', async () => {
    const readSkillResource = vi.fn(async (uri: string) => ({
      resource: { text: `contract for ${uri}` },
    }));
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const result = await runTool(delegate, { work_order: pageWorkOrder() });
    expect(result.isError).not.toBe(true);
    expect(readSkillResource).not.toHaveBeenCalled();
    const context = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
    const prepared = await runTool(context, {}, { agentId: 'child-1' });
    expect(prepared.content).toContain('skill://locode-page/references/page-schema.md');
  });

  it('does not report a background launch as completed', async () => {
    const traces: Array<{ name: string; data?: Record<string, unknown> }> = [];
    const tools = createLocodePageRuntimeToolFactory().createTools(undefined);
    const result = await runTool(
      tools.find((t) => t.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: pageWorkOrder(), run_in_background: true },
      {
        trace: { traceId: 'background-page' },
        traceSink: {
          emit: (event) => {
            traces.push(event);
          },
        },
        runSubagent: async function* (input) {
          expect(input.runInBackground).toBe(true);
          yield {
            type: 'subagent_start',
            agentId: 'child-1',
            agentType: LOCODE_PAGE_WRITER_AGENT,
            description: 'page',
            async: true,
            runId: 'background-1',
            state: 'running',
          };
          return 'started';
        },
      },
    );
    expect(result.isError).not.toBe(true);
    expect(result.data).toMatchObject({ runId: 'background-1', status: 'running' });
    expect(result.content).toContain('Do not stage, commit, or overwrite');
    expect(traces.some((t) => t.name === 'page.terminal')).toBe(false);
    expect(traces.some((t) => t.name === 'page.delegate.background')).toBe(true);
  });

  it('rejects an incomplete child result even when the generic runner does not flag an error', async () => {
    const tools = createLocodePageRuntimeToolFactory().createTools(undefined);
    const result = await runTool(
      tools.find((t) => t.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: pageWorkOrder() },
      {
        runSubagent: async function* () {
          yield* runningSubagent('started');
          yield {
            type: 'subagent_result',
            agentId: 'child-1',
            result: 'validation not reached',
            state: 'incomplete',
            isError: false,
          };
          return 'validation not reached';
        },
      },
    );
    expect(result.isError).toBe(true);
    expect(result.data).toMatchObject({ status: 'failed' });
  });

  it('rejects an incomplete page work order before reading resources or starting a child', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const readResource = vi.fn();
    const runSubagent = vi.fn();
    const result = await runTool(
      delegate,
      { work_order: { applicationId: 'app-1' } },
      {
        readResource,
        runSubagent,
      },
    );

    expect(result.isError).toBe(true);
    expect(result.errorCode).toBe('LOCODE_PAGE_WORK_ORDER_INCOMPLETE');
    expect(readResource).not.toHaveBeenCalled();
    expect(runSubagent).not.toHaveBeenCalled();
  });

  it('provides reference paths without preloading or truncating guidance', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const pageContext = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
    const readResource = vi.fn(async (uri: string) => ({
      content: [{ type: 'text', text: `contract for ${uri}\n${'x'.repeat(20_000)}` }],
    }));
    let childInput: Parameters<ToolExecutionContext['runSubagent']>[0] | undefined;
    const runSubagent = (input: Parameters<ToolExecutionContext['runSubagent']>[0]) => {
      childInput = input;
      return runningSubagent('page ready');
    };
    const workOrder = pageWorkOrder();
    const result = await runTool(
      delegate,
      { work_order: workOrder },
      {
        readResource,
        runSubagent,
      },
    );

    expect(result.isError).not.toBe(true);
    expect(childInput).toMatchObject({
      agentType: LOCODE_PAGE_WRITER_AGENT,
      access: 'write',
      writeScopes: [workOrder.page.path],
      runInBackground: true,
    });
    expect(childInput?.prompt).toContain(LOCODE_PAGE_CONTEXT_TOOL_NAME);
    expect(childInput?.prompt).toContain(workOrder.page.path);
    expect(childInput?.prompt).not.toContain('"fields"');
    expect(readResource).not.toHaveBeenCalled();
    expect(result.data).toMatchObject({ targetPath: workOrder.page.path });
    const firstContext = await runTool(
      pageContext,
      {},
      { readResource, runSubagent, agentId: 'child-1' },
    );
    expect(firstContext.content).toContain('## Structured work order');
    expect(firstContext.content).toContain('"fileId": "page-list-1"');
    expect(firstContext.content).toContain('skill://locode-page/references/page-schema.md');
    const repeatedContext = await runTool(
      pageContext,
      {},
      { readResource, runSubagent, agentId: 'child-1' },
    );
    expect(repeatedContext.content).toBe(firstContext.content);
  });

  it('keeps ordinary form delegation independent of model lookup and includes editable row guidance', async () => {
    const readModelContext = vi.fn(async () => {
      throw new Error('model service unavailable');
    });
    const factory = createLocodePageRuntimeToolFactory({ readModelContext });
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const context = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
    const workOrder = pageWorkOrder();
    workOrder.page.kind = 'form';
    const readResource = vi.fn(async (uri: string) => ({
      content: [{ type: 'text', text: `contract for ${uri}` }],
    }));
    const runSubagent = () => runningSubagent('page ready');
    const result = await runTool(
      delegate,
      { work_order: workOrder },
      { readResource, runSubagent },
    );
    expect(result.isError).not.toBe(true);
    expect(readModelContext).not.toHaveBeenCalled();
    expect(readResource).not.toHaveBeenCalled();
    const prepared = await runTool(context, {}, { readResource, runSubagent, agentId: 'child-1' });
    expect(prepared.content).toContain('editable-detail-table.md');
  });

  it.each(['MCP', 'skill-resource'])(
    'delivers reviewed model semantics via %s and rejects a stale model before writing',
    async (channel) => {
      const basis = {
        moduleId: 'model-module',
        reviewId: 'review-1',
        contentHash: 'a'.repeat(64),
        draftRevisions: { '': 5 },
        objectIds: ['item'],
      };
      const definition = {
        ontologyId: 'business',
        scope: { applicationId: 'app-1', moduleId: 'model-module' },
        'x-design-review': {
          status: 'approved',
          reviewId: basis.reviewId,
          contentHash: basis.contentHash,
          draftRevisions: basis.draftRevisions,
        },
        objects: [
          {
            id: 'item',
            displayName: 'Item',
            properties: [
              {
                id: 'quantity',
                displayName: 'Quantity',
                type: 'number',
                required: true,
                scale: 2,
                unit: 'kg',
                description: '',
              },
            ],
          },
        ],
      };
      const raw = {
        kind: 'reviewed-design-generation-context',
        runnable: false,
        definition,
        contentHash: basis.contentHash,
        draftRevisions: basis.draftRevisions,
      };
      const readModelContext = vi.fn(async () => structuredClone(raw));
      const readResource = vi.fn(async (uri: string) => ({ text: `contract for ${uri}` }));
      const factory = createLocodePageRuntimeToolFactory({
        readModelContext,
      });
      const tools = factory.createTools(undefined);
      const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
      const pageContext = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
      const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
      const workOrder = pageWorkOrder();
      workOrder.modelBasis = basis;
      workOrder.fields = [
        {
          name: 'lines[].quantity',
          label: 'Manual label',
          type: 'number',
          required: true,
          usage: 'editable quantity',
          modelElementRef: 'item.quantity',
        },
      ];
      const memory = createMemoryWorkspace();
      const abortSignal = new AbortController().signal;
      const options = {
        abortSignal,
        workspace: memory.workspace,
        ...(channel === 'MCP' ? { readResource } : {}),
      };
      const delegated = await runTool(delegate, { work_order: workOrder }, options);
      expect(delegated.isError).not.toBe(true);
      expect(readModelContext).toHaveBeenCalledWith('app-1', 'model-module', abortSignal);
      const delivered = await runTool(pageContext, {}, { ...options, agentId: 'child-1' });
      expect(delivered.content).toContain('Verified business model basis');
      expect(delivered.content).toContain('"scale":2');
      expect(delivered.content).toContain('"unit":"kg"');
      expect(delivered.content).toContain('lines[].quantity');
      expect(delivered.content).toContain('Manual label');
      definition.objects[0]!.properties[0]!.description = 'business rule '.repeat(800);
      const freshTools = createLocodePageRuntimeToolFactory({
        readModelContext,
      }).createTools(undefined);
      const completeRules = await runTool(
        freshTools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
        { work_order: workOrder },
        options,
      );
      expect(completeRules.isError).not.toBe(true);
      const completeContext = await runTool(
        freshTools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!,
        {},
        { ...options, agentId: 'child-1' },
      );
      expect(completeContext.content).toContain(definition.objects[0]!.properties[0]!.description);
      definition.objects[0]!.properties[0]!.description = 'business rule '.repeat(2_000);
      const oversized = await runTool(
        delegate,
        { work_order: workOrder },
        {
          ...options,
          runSubagent: () => runningSubagent('large context', 'child-large'),
        },
      );
      expect(oversized.isError).not.toBe(true);
      const full = await runTool(pageContext, {}, { ...options, agentId: 'child-large' });
      expect(full.content).toContain(definition.objects[0]!.properties[0]!.description);
      definition.objects[0]!.properties[0]!.description = '';
      raw.draftRevisions = { '': 6 };
      const rejected = await runTool(
        submit,
        { page: submittedPage(workOrder) },
        { ...options, agentId: 'child-1' },
      );
      expect(rejected.errorCode).toBe('LOCODE_PAGE_MODEL_BASIS_CHANGED');
      expect(memory.writes).toHaveLength(0);
    },
  );

  it.each(['delegate', 'submit'] as const)(
    'cancels a pending model-context %s read without late authorization or a local write',
    async (operation) => {
      const order = pageWorkOrder();
      const basis = {
        moduleId: 'model-module',
        reviewId: 'review-cancel',
        contentHash: 'a'.repeat(64),
        draftRevisions: { '': 5 },
        objectIds: ['item'],
      };
      order.modelBasis = basis;
      const raw = {
        kind: 'reviewed-design-generation-context',
        runnable: false,
        contentHash: basis.contentHash,
        draftRevisions: basis.draftRevisions,
        definition: {
          scope: { applicationId: order.applicationId, moduleId: basis.moduleId },
          'x-design-review': { status: 'approved', ...basis },
          objects: [{ id: 'item', properties: [] }],
        },
      };
      const readModelContext = vi.fn(async () => structuredClone(raw));
      const tools = createLocodePageRuntimeToolFactory({
        readModelContext,
      }).createTools(undefined);
      const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
      const memory = createMemoryWorkspace();
      if (operation === 'submit')
        expect(
          (await runTool(delegate, { work_order: order }, { workspace: memory.workspace })).isError,
        ).not.toBe(true);
      let entered!: () => void;
      const reading = new Promise<void>((resolve) => {
        entered = resolve;
      });
      let release!: (value: typeof raw) => void;
      const pending = new Promise<typeof raw>((resolve) => {
        release = resolve;
      });
      readModelContext.mockImplementationOnce(() => {
        entered();
        return pending;
      });
      const abort = new AbortController();
      const runSubagent = vi.fn(() => runningSubagent('should not start'));
      const result =
        operation === 'delegate'
          ? runTool(
              delegate,
              { work_order: order },
              {
                workspace: memory.workspace,
                abortSignal: abort.signal,
                runSubagent,
              },
            )
          : runTool(
              tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!,
              { page: submittedPage(order) },
              {
                workspace: memory.workspace,
                abortSignal: abort.signal,
                agentId: 'child-1',
              },
            );
      const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' });
      await reading;
      abort.abort();
      release(structuredClone(raw));
      await rejected;
      expect(readModelContext.mock.lastCall).toEqual([
        order.applicationId,
        basis.moduleId,
        abort.signal,
      ]);
      expect(runSubagent).not.toHaveBeenCalled();
      expect(memory.writes).toHaveLength(0);
      if (operation === 'delegate') {
        const context = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
        expect((await runTool(context, {}, { agentId: 'child-1' })).errorCode).toBe(
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }
    },
  );

  it('rejects model basis without a context provider instead of silently generating without it', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const delegate = factory
      .createTools(undefined)
      .find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const order = pageWorkOrder();
    order.modelBasis = {
      moduleId: 'module-business',
      reviewId: 'review-1',
      contentHash: 'a'.repeat(64),
      draftRevisions: { '': 5 },
      objectIds: ['item'],
    };
    const runSubagent = vi.fn();
    const result = await runTool(delegate, { work_order: order }, { runSubagent });
    expect(result.errorCode).toBe('LOCODE_PAGE_MODEL_BASIS_INVALID');
    expect(runSubagent).not.toHaveBeenCalled();
  });

  it('submits PageSchema node arrays through its bound atomic path without generic Write approval', async () => {
    const genericWriteExecute = vi.fn(async function* () {
      yield* [];
      throw new Error('page submit must not call generic Write');
    });
    const writeTool: RuntimeTool = {
      name: 'Write',
      description: 'test write',
      inputSchema: { type: 'object' },
      effects: { workspace: 'write' },
      execute: genericWriteExecute,
    };
    const memory = createMemoryWorkspace();
    const permissionRequest = vi.fn(async function* () {
      yield* [];
      return { behavior: 'allow' as const };
    });
    const releaseWriter = vi.fn();
    const acquireWorkspaceWriter = vi.fn(async () => releaseWriter);
    const activateSkillsForPaths = vi.fn(async () => undefined);
    const traceEvents: Array<{ name: string; data?: Record<string, unknown> }> = [];
    const trace = {
      traceId: 'trace-page-submit',
      runId: 'root-page-submit',
      rootRunId: 'root-page-submit',
      level: 'metadata' as const,
    };
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(writeTool);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    expect(submit.inputSchema).toMatchObject({
      required: ['page'],
      additionalProperties: false,
    });
    const workOrder = pageWorkOrder();
    const contextOptions = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
      permissionChannel: { request: permissionRequest },
      activateSkillsForPaths,
      trace,
      traceSink: {
        emit: (event: { name: string; data?: Record<string, unknown> }) => traceEvents.push(event),
      },
    };
    const delegated = await runTool(delegate, { work_order: workOrder }, contextOptions);
    expect(delegated.isError).not.toBe(true);
    const page = {
      id: workOrder.page.fileId,
      name: workOrder.page.name,
      moduleId: workOrder.page.moduleId,
      type: 'page',
      body: [{ component: 'Container', id: 'root', children: [] }],
      viewport: { mode: 'content', widthMode: 'fluid' },
      state: { count: { type: 'number', default: 0 } },
      methods: { save: { body: [] } },
    };
    const execution = await runToolWithEvents(
      submit,
      { page },
      {
        ...contextOptions,
        agentId: 'child-1',
        acquireWorkspaceWriter,
        onEvent(event) {
          if (event.type === 'file_write_applied') expect(releaseWriter).toHaveBeenCalledOnce();
        },
      },
    );
    const result = execution.result;

    expect(result.isError).not.toBe(true);
    expect(genericWriteExecute).not.toHaveBeenCalled();
    expect(permissionRequest).not.toHaveBeenCalled();
    expect(acquireWorkspaceWriter).toHaveBeenCalledWith([workOrder.page.path]);
    expect(releaseWriter).toHaveBeenCalledOnce();
    expect(memory.writes).toHaveLength(1);
    expect(memory.writes[0]?.path).toBe(workOrder.page.path);
    const content = memory.writes[0]!.content;
    expect(JSON.parse(content)).toEqual(page);
    expect(content).not.toContain('"_raw"');
    expect(execution.events).toContainEqual(
      expect.objectContaining({
        type: 'file_write_applied',
        filePath: workOrder.page.path,
        mode: 'create',
      }),
    );
    expect(activateSkillsForPaths).toHaveBeenCalledWith([workOrder.page.path]);
    expect(result.data).toMatchObject({ submission: 1 });
    expect(traceEvents.map((event) => event.name)).toEqual(
      expect.arrayContaining([
        'page.work_order.accepted',
        'page.submit.started',
        'page.model.generated',
        'page.atomic_write.started',
        'page.atomic_write.completed',
        'page.submit.completed',
      ]),
    );
    const serializedTrace = JSON.stringify(traceEvents);
    expect(serializedTrace).not.toContain(workOrder.page.path);
    expect(serializedTrace).not.toContain('"children"');
    const unbound = await runTool(submit, { page }, contextOptions);
    expect(unbound).toMatchObject({
      isError: true,
      errorCode: 'LOCODE_PAGE_WORK_ORDER_MISMATCH',
    });
  });

  it('reports precise submit-contract failures without accepting wrapper fields', () => {
    const submit = createLocodePageRuntimeToolFactory()
      .createTools(undefined)
      .find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const basePage = {
      id: 'page-1',
      name: '账号列表',
      moduleId: 'account-module',
      type: 'page',
      body: {},
    };
    const reject = (input: unknown) =>
      expect(() =>
        admitRuntimeToolCall({ id: 'submit-call', name: LOCODE_PAGE_SUBMIT_TOOL_NAME, input }, [
          submit,
        ]),
      ).toThrowError(expect.objectContaining({ code: 'TOOL_INPUT_SCHEMA_INVALID' }));

    reject({ page: JSON.stringify(basePage) });
    reject({ page: { ...basePage, type: 'api' } });
    reject({ path: '/workspace/账号.page.json', page: basePage });
    for (const body of [undefined, null, ['invalid-node'], [{ component: 'Container' }]]) {
      expect(() =>
        admitRuntimeToolCall(
          {
            id: 'valid-submit',
            name: LOCODE_PAGE_SUBMIT_TOOL_NAME,
            input: { page: { ...basePage, body } },
          },
          [submit],
        ),
      ).not.toThrow();
    }
  });

  it.each(['list', 'form', 'detail', 'dashboard', 'workbench', 'custom'] as const)(
    'accepts %s work orders without an irrelevant record-key requirement',
    (kind) => {
      const delegate = createLocodePageRuntimeToolFactory()
        .createTools(undefined)
        .find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
      const order = pageWorkOrder();
      order.page.kind = kind;
      order.page.components = ['Badge', 'customWidget'];
      delete order.primaryKey;
      const admit = () =>
        admitRuntimeToolCall(
          { id: 'identity-check', name: delegate.name, input: { work_order: order } },
          [delegate],
        );
      expect(admit).not.toThrow();
      order.primaryKey = 'itemId';
      expect(admit).not.toThrow();
    },
  );

  it('rereads the bound edit target and rejects target reads in create mode', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const readTarget = tools.find((tool) => tool.name === LOCODE_PAGE_READ_TARGET_TOOL_NAME)!;
    const editOrder = pageWorkOrder();
    editOrder.page.mode = 'edit';
    const memory = createMemoryWorkspace(existingFile('{"type":"page"}'));
    const fileStateSet = vi.fn();
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
      fileState: createFileState({ set: fileStateSet }),
    };
    await runTool(delegate, { work_order: editOrder }, options);
    const first = await runTool(readTarget, {}, { ...options, agentId: 'child-1' });
    const repeated = await runTool(readTarget, {}, { ...options, agentId: 'child-1' });
    expect(first.content).toBe('{"type":"page"}');
    expect(repeated.content).toBe(first.content);
    expect(memory.workspace.readTextWithMetadata).toHaveBeenCalledTimes(3);
    expect(fileStateSet).toHaveBeenCalledWith(
      editOrder.page.path,
      expect.objectContaining({ content: '{"type":"page"}', isPartialView: false }),
    );

    const createFactory = createLocodePageRuntimeToolFactory();
    const createTools = createFactory.createTools(undefined);
    const createOptions = {
      ...options,
      workspace: createMemoryWorkspace().workspace,
    };
    await runTool(
      createTools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: pageWorkOrder() },
      createOptions,
    );
    const denied = await runTool(
      createTools.find((tool) => tool.name === LOCODE_PAGE_READ_TARGET_TOOL_NAME)!,
      {},
      { ...createOptions, agentId: 'child-1' },
    );
    expect(denied.errorCode).toBe('LOCODE_PAGE_TARGET_READ_NOT_ALLOWED');
  });

  it('uses the delegation snapshot without a read stamp and rejects stale edits with CAS', async () => {
    const memory = createMemoryWorkspace(existingFile('{"type":"page","revision":1}', 'v1'));
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const readTarget = tools.find((tool) => tool.name === LOCODE_PAGE_READ_TARGET_TOOL_NAME)!;
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const workOrder = pageWorkOrder();
    workOrder.page.mode = 'edit';
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
    };
    await runTool(delegate, { work_order: workOrder }, options);
    const page = submittedPage(workOrder);

    const unread = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(unread.isError).not.toBe(true);

    memory.replace(existingFile('{"type":"page","revision":2}', 'v3'));
    const read = await runTool(readTarget, {}, { ...options, agentId: 'child-1' });
    expect(read.isError).not.toBe(true);
    expect(read.content).toBe('{"type":"page","revision":2}');
    // Reading an external revision must not turn it into this work order's baseline.
    const stale = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(stale).toMatchObject({
      isError: true,
      errorCode: 'AGENT_WRITE_CONFLICT',
    });
    expect(memory.writes).toHaveLength(1);
  });

  it('atomically updates the exact edit target after read_target establishes its snapshot', async () => {
    const memory = createMemoryWorkspace(existingFile('{"type":"page","revision":1}', 'v1'));
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const workOrder = pageWorkOrder();
    workOrder.page.mode = 'edit';
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
    };
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_READ_TARGET_TOOL_NAME)!,
      {},
      { ...options, agentId: 'child-1' },
    );
    const execution = await runToolWithEvents(
      tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!,
      { page: submittedPage(workOrder) },
      { ...options, agentId: 'child-1' },
    );
    expect(execution.result.isError).not.toBe(true);
    expect(memory.writes).toHaveLength(1);
    expect(execution.events).toContainEqual(
      expect.objectContaining({
        type: 'file_write_applied',
        filePath: workOrder.page.path,
        mode: 'update',
      }),
    );
  });

  it('rejects an edit work order when its bound target is missing', async () => {
    const memory = createMemoryWorkspace();
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const workOrder = pageWorkOrder();
    workOrder.page.mode = 'edit';
    const runSubagent = vi.fn(() => runningSubagent('started'));
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent,
      workspace: memory.workspace,
    };
    const result = await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    expect(result).toMatchObject({
      isError: true,
      errorCode: 'LOCODE_PAGE_TARGET_UNAVAILABLE',
    });
    expect(runSubagent).not.toHaveBeenCalled();
    expect(options.readResource).not.toHaveBeenCalled();
  });

  it('rejects a create work order whose target already exists before starting the child', async () => {
    const memory = createMemoryWorkspace(existingFile('{"type":"page"}', 'v1'));
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const workOrder = pageWorkOrder();
    const runSubagent = vi.fn(() => runningSubagent('started'));
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent,
      workspace: memory.workspace,
    };
    const result = await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    expect(result).toMatchObject({
      isError: true,
      errorCode: 'LOCODE_PAGE_CREATE_TARGET_EXISTS',
    });
    expect(runSubagent).not.toHaveBeenCalled();
    expect(options.readResource).not.toHaveBeenCalled();
    expect(memory.writes).toHaveLength(0);
  });

  it('does not overwrite a create-mode target that appeared after delegation', async () => {
    const memory = createMemoryWorkspace();
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const workOrder = pageWorkOrder();
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
    };
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    memory.replace(existingFile('{"type":"page"}', 'v1'));
    const result = await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!,
      { page: submittedPage(workOrder) },
      { ...options, agentId: 'child-1' },
    );
    expect(result).toMatchObject({ isError: true, errorCode: 'AGENT_WRITE_CONFLICT' });
    expect(memory.writes).toHaveLength(0);
  });

  it('rejects a submission when the bound target resolves to a different path', async () => {
    const memory = createMemoryWorkspace();
    const workOrder = pageWorkOrder();
    const resolvePath = vi
      .fn<WorkspaceAdapter['resolvePath']>()
      .mockResolvedValueOnce(workOrder.page.path)
      .mockResolvedValueOnce('/workspace/其他目录/越界.page.json');
    const workspace = { ...memory.workspace, resolvePath };
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace,
    };
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    const result = await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!,
      { page: submittedPage(workOrder) },
      { ...options, agentId: 'child-1' },
    );
    expect(result).toMatchObject({
      isError: true,
      errorCode: 'LOCODE_PAGE_WORK_ORDER_MISMATCH',
    });
    expect(memory.writes).toHaveLength(0);
  });

  it('binds concurrent same-path delegates to their own authorization objects', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const pageContext = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
    const firstOrder = pageWorkOrder();
    firstOrder.page.fileId = 'page-first';
    firstOrder.page.name = '第一个页面';
    const secondOrder = structuredClone(firstOrder);
    secondOrder.page.fileId = 'page-second';
    secondOrder.page.name = '第二个页面';
    const readResource = vi.fn(async (uri: string) => ({ text: `contract for ${uri}` }));

    async function* firstChild(): AsyncGenerator<AgentStreamEvent, string> {
      await runTool(
        delegate,
        { work_order: secondOrder },
        {
          readResource,
          runSubagent: () => runningSubagent('second ready', 'child-second'),
        },
      );
      yield* runningSubagent('first ready', 'child-first');
      return 'first ready';
    }

    await runTool(
      delegate,
      { work_order: firstOrder },
      { readResource, runSubagent: () => firstChild() },
    );
    const firstContext = await runTool(pageContext, {}, { readResource, agentId: 'child-first' });
    const secondContext = await runTool(pageContext, {}, { readResource, agentId: 'child-second' });
    expect(firstContext.content).toContain('"fileId": "page-first"');
    expect(secondContext.content).toContain('"fileId": "page-second"');
  });

  it('keeps a long-running binding valid and permits necessary repairs beyond three submissions', async () => {
    const memory = createMemoryWorkspace();
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const workOrder = pageWorkOrder();
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
    };
    const delegated = await runTool(delegate, { work_order: workOrder }, options);
    expect(delegated.isError).not.toBe(true);
    const page = {
      id: workOrder.page.fileId,
      name: workOrder.page.name,
      moduleId: workOrder.page.moduleId,
      type: 'page',
      body: {},
    };
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
    try {
      for (let index = 0; index < 4; index += 1) {
        const result = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
        expect(result.isError).not.toBe(true);
        expect(result.data?.diagnostics).toEqual(validateDocument({ kind: 'page', content: page }));
      }
      expect(memory.writes).toHaveLength(4);
    } finally {
      clock.mockRestore();
    }
  });

  it('keeps repair submissions CAS-safe after Locode normalizes JSON readback', async () => {
    const memory = createMemoryWorkspace(missingFile(), { normalizeJsonOnWrite: true });
    const delegatedTool = (name: string): RuntimeTool => ({
      name,
      description: name,
      inputSchema: { type: 'object' },
      effects: { workspace: 'read' },
      async *execute() {
        yield* [];
        return { content: 'ok', data: { ok: true } };
      },
    });
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(
      undefined,
      delegatedTool('mcp__locode_artifact__validate'),
      delegatedTool('mcp__locode_artifact__diff'),
    );
    const workOrder = pageWorkOrder();
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
    };
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const page = submittedPage(workOrder);

    const initial = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(initial.isError).not.toBe(true);
    for (const toolName of ['mcp__locode_page__validate', 'mcp__locode_page__diff']) {
      const result = await runTool(
        tools.find((tool) => tool.name === toolName)!,
        {},
        { ...options, agentId: 'child-1' },
      );
      expect(result.isError).not.toBe(true);
    }

    const initialWrite = memory.writes[0]!;
    const readBack = await memory.workspace.readTextWithMetadata(workOrder.page.path);
    expect(initialWrite.content.endsWith('\n')).toBe(true);
    expect(readBack.content).toBe(initialWrite.content);
    expect(readBack.contentHash).toBe(`hash:${initialWrite.content}`);

    const repair = await runTool(
      submit,
      { page: { ...page, body: { component: 'div' } } },
      { ...options, agentId: 'child-1' },
    );
    expect(repair.isError).not.toBe(true);
    expect(memory.writes).toHaveLength(2);
    expect(memory.writes[1]!.content.endsWith('\n')).toBe(true);
  });

  it('does not absorb an external write that races after a successful submit', async () => {
    const memory = createMemoryWorkspace(missingFile(), { normalizeJsonOnWrite: true });
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const workOrder = pageWorkOrder();
    const activateSkillsForPaths = vi.fn(async () => {
      memory.replace(existingFile('{"external":true}', 'v2'));
    });
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
      activateSkillsForPaths,
    };
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const page = submittedPage(workOrder);
    const initial = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(initial.isError).not.toBe(true);

    const repair = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(repair).toMatchObject({ isError: true, errorCode: 'AGENT_WRITE_CONFLICT' });
    expect(memory.writes).toHaveLength(1);
  });

  it('keeps the committed authorization snapshot when a post-write skill refresh fails', async () => {
    const memory = createMemoryWorkspace();
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const workOrder = pageWorkOrder();
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
      workspace: memory.workspace,
      activateSkillsForPaths: vi.fn(async () => {
        throw new Error('simulated skill refresh failure');
      }),
    };
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const page = submittedPage(workOrder);

    const initial = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(initial.isError).not.toBe(true);
    expect(initial).toMatchObject({
      data: { postWriteWarnings: [{ code: 'SKILL_REFRESH_FAILED' }] },
    });
    expect(initial.contextPatch).toBeUndefined();
    const repair = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(repair.isError).not.toBe(true);
    expect(memory.writes).toHaveLength(2);
  });

  it('binds validate and diff to the delegated target without model-supplied paths', async () => {
    const calls: Array<{ name: string; input: unknown }> = [];
    const delegatedTool = (name: string): RuntimeTool => ({
      name,
      description: name,
      inputSchema: { type: 'object' },
      effects: { workspace: 'read' },
      async *execute(input) {
        yield* [];
        calls.push({ name, input });
        return { content: 'ok', data: { ok: true } };
      },
    });
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(
      undefined,
      delegatedTool('mcp__locode_artifact__validate'),
      delegatedTool('mcp__locode_artifact__diff'),
    );
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => runningSubagent('started'),
    };
    const workOrder = pageWorkOrder();
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    await runTool(
      tools.find((tool) => tool.name === 'mcp__locode_page__validate')!,
      {},
      { ...options, agentId: 'child-1' },
    );
    await runTool(
      tools.find((tool) => tool.name === 'mcp__locode_page__diff')!,
      {},
      { ...options, agentId: 'child-1' },
    );
    expect(calls).toEqual([
      { name: 'mcp__locode_artifact__validate', input: { paths: [workOrder.page.path] } },
      { name: 'mcp__locode_artifact__diff', input: { paths: [workOrder.page.path] } },
    ]);
  });
});

function pageWorkOrder(): LocodePageWorkOrder {
  return {
    applicationId: 'app-1',
    page: {
      fileId: 'page-list-1',
      moduleId: 'module-business',
      name: '事项清单',
      path: '/workspace/事项管理/事项清单.page.json',
      kind: 'list',
      mode: 'create',
      components: ['table', 'form', 'datePicker'],
    },
    primaryKey: 'itemId',
    fields: [
      {
        name: 'itemTitle',
        label: '事项标题',
        type: 'string',
        required: true,
        usage: 'query and table column',
      },
    ],
    apis: [
      {
        fileId: 'api-item-list',
        purpose: 'query paged items',
        method: 'GET',
        requestFields: ['itemTitle', 'pageNo', 'pageSize'],
        responseFields: ['dataList', 'pageDesc'],
      },
    ],
    features: ['search', 'pagination', 'empty state'],
    actions: ['新增', '查看', '编辑', '删除'],
    referencedPages: [],
    acceptanceCriteria: ['列表可以查询和分页', '所有 API 使用真实 fileId'],
  };
}

function submittedPage(workOrder: LocodePageWorkOrder): Record<string, unknown> {
  return {
    id: workOrder.page.fileId,
    name: workOrder.page.name,
    moduleId: workOrder.page.moduleId,
    type: 'page',
    body: {},
  };
}

function missingFile(): WorkspaceTextFile {
  return {
    exists: false,
    content: '',
    encoding: 'utf8',
    lineEndings: 'LF',
  };
}

function existingFile(content: string, version = 'v1'): WorkspaceTextFile {
  return {
    exists: true,
    content,
    encoding: 'utf8',
    lineEndings: 'LF',
    mtimeMs: Number(version.replace(/\D/g, '')) || 1,
    contentHash: `hash:${content}`,
    version,
  };
}

function createMemoryWorkspace(
  initial: WorkspaceTextFile = missingFile(),
  workspaceOptions: { normalizeJsonOnWrite?: boolean } = {},
): {
  workspace: WorkspaceAdapter;
  writes: Array<{ path: string; content: string }>;
  replace(next: WorkspaceTextFile): void;
} {
  let current = { ...initial };
  let revision = Number(current.version?.replace(/\D/g, '')) || 0;
  const writes: Array<{ path: string; content: string }> = [];
  const conflict = () => Object.assign(new Error('CAS conflict'), { code: 'AGENT_WRITE_CONFLICT' });
  const workspace: WorkspaceAdapter = {
    capabilities: { atomicWriteCas: true },
    cwd: () => '/workspace',
    resolvePath: vi.fn(async (path: string) => path.replace(/\\/g, '/')),
    isSamePath: (left, right) => left.replace(/\\/g, '/') === right.replace(/\\/g, '/'),
    async stat() {
      return {
        exists: current.exists,
        isFile: current.exists,
        isDirectory: false,
        size: current.content.length,
        mtimeMs: current.mtimeMs,
        version: current.version,
      };
    },
    async readTextRange() {
      throw new Error('not used');
    },
    readTextWithMetadata: vi.fn(async () => ({ ...current })),
    writeTextAtomic: vi.fn(async (path, content, options) => {
      if (options.expectedExists !== undefined && options.expectedExists !== current.exists) {
        throw conflict();
      }
      if (options.expectedVersion !== undefined && options.expectedVersion !== current.version) {
        throw conflict();
      }
      if (
        options.expectedContentHash !== undefined &&
        options.expectedContentHash !== current.contentHash
      ) {
        throw conflict();
      }
      revision += 1;
      const persistedContent = workspaceOptions.normalizeJsonOnWrite
        ? `${JSON.stringify(JSON.parse(content), null, 2)}\n`
        : content;
      current = existingFile(persistedContent, `v${revision}`);
      writes.push({ path, content });
      return {
        mtimeMs: current.mtimeMs,
        contentHash: `hash:${content}`,
        version: current.version,
      };
    }),
    async listDir() {
      return [];
    },
    async glob() {
      return [];
    },
    async grep() {
      return [];
    },
  };
  return {
    workspace,
    writes,
    replace(next) {
      current = { ...next };
      revision = Math.max(revision, Number(current.version?.replace(/\D/g, '')) || 0);
    },
  };
}

function createFileState(overrides: { set?: ReturnType<typeof vi.fn> } = {}) {
  const values = new Map<string, unknown>();
  return {
    get(path: string) {
      return values.get(path);
    },
    set(path: string, value: unknown) {
      values.set(path, value);
      overrides.set?.(path, value);
    },
    delete(path: string) {
      values.delete(path);
    },
    clear() {
      values.clear();
    },
  };
}

type RunToolOptions = {
  abortSignal?: AbortSignal;
  subagents?: ToolExecutionContext['subagents'];
  readResource?: (uri: string) => Promise<unknown>;
  runSubagent?: ToolExecutionContext['runSubagent'];
  agentId?: string;
  readTextWithMetadata?: () => Promise<WorkspaceTextFile>;
  workspace?: WorkspaceAdapter;
  fileState?: ReturnType<typeof createFileState>;
  permissionChannel?: ToolExecutionContext['services']['permissionChannel'];
  activateSkillsForPaths?: (paths: string[]) => Promise<void>;
  acquireWorkspaceWriter?: ToolExecutionContext['acquireWorkspaceWriter'];
  onEvent?: (event: AgentStreamEvent) => void;
  trace?: ToolExecutionContext['trace'];
  traceSink?: ToolExecutionContext['traceSink'];
};

async function runTool(
  tool: RuntimeTool,
  input: unknown,
  options: RunToolOptions = {},
): Promise<ToolExecutionResult> {
  return (await runToolWithEvents(tool, input, options)).result;
}

async function runToolWithEvents(
  tool: RuntimeTool,
  input: unknown,
  options: RunToolOptions = {},
): Promise<{ result: ToolExecutionResult; events: AgentStreamEvent[] }> {
  const fallbackWorkspace = createMemoryWorkspace().workspace;
  const workspace =
    options.workspace ??
    (options.readTextWithMetadata
      ? { ...fallbackWorkspace, readTextWithMetadata: options.readTextWithMetadata }
      : fallbackWorkspace);
  const context = {
    toolUseId: 'tool-1',
    agentId: options.agentId ?? 'agent-1',
    trace: options.trace,
    traceSink: options.traceSink,
    subagents: options.subagents,
    runSubagent:
      options.runSubagent ??
      (() => {
        return runningSubagent('done');
      }),
    services: {
      abortSignal: options.abortSignal ?? new AbortController().signal,
      sessionId: 'session-1',
      cwd: '/workspace',
      currentDirectory: '/workspace',
      workspace,
      fileState: options.fileState ?? createFileState(),
      permissionChannel:
        options.permissionChannel ??
        ({
          async *request() {
            yield* [];
            return { behavior: 'allow' as const };
          },
        } satisfies ToolExecutionContext['services']['permissionChannel']),
      activateSkillsForPaths: options.activateSkillsForPaths,
      mcp: options.readResource
        ? {
            async listResources() {
              return [];
            },
            readResource: options.readResource,
          }
        : undefined,
    },
    acquireWorkspaceWriter: options.acquireWorkspaceWriter,
  } as unknown as ToolExecutionContext;
  const toolInput =
    tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME
      ? { run_in_background: true, ...(input as Record<string, unknown>) }
      : input;
  const iterator = tool.execute(toolInput, context);
  const events: AgentStreamEvent[] = [];
  while (true) {
    const step = await iterator.next();
    if (step.done) return { result: step.value, events };
    options.onEvent?.(step.value);
    events.push(step.value);
  }
}

async function* runningSubagent(
  result: string,
  agentId = 'child-1',
): AsyncGenerator<AgentStreamEvent, string> {
  yield {
    type: 'subagent_start',
    agentId,
    agentType: LOCODE_PAGE_WRITER_AGENT,
    description: 'page writer',
    async: true,
    runId: 'run-1',
    rootRunId: 'root-1',
    traceId: 'trace-1',
  };
  return result;
}
