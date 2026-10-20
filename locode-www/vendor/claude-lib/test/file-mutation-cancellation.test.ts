import { describe, expect, it, vi } from 'vitest';
import type {
  AgentStreamEvent,
  RuntimeTool,
  ToolExecutionContext,
} from '../packages/core/src/browser.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import { createEditTool } from '../packages/core/src/tools/file/createEditTool.js';
import { createDeleteTool } from '../packages/core/src/tools/file/createDeleteTool.js';
import { createMoveTool } from '../packages/core/src/tools/file/createMoveTool.js';
import { createDirectoryTool } from '../packages/core/src/tools/file/createDirectoryTool.js';
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js';
import { autoPermission, createTempWorkspace, createTestContainer, runTool } from './helpers.js';

const mutations = [
  {
    name: 'Write',
    tool: createWriteTool,
    input: { file_path: 'a.txt', content: 'after' },
    method: 'writeTextAtomic',
    event: 'file_write_applied',
  },
  {
    name: 'Edit',
    tool: createEditTool,
    input: { file_path: 'a.txt', old_string: 'before', new_string: 'after' },
    method: 'writeTextAtomic',
    event: 'file_edit_applied',
  },
  {
    name: 'Delete',
    tool: createDeleteTool,
    input: { file_path: 'a.txt' },
    method: 'deleteFile',
    event: 'file_delete_applied',
  },
  {
    name: 'Move',
    tool: createMoveTool,
    input: { source_path: 'a.txt', destination_path: 'b.txt' },
    method: 'movePath',
    event: 'file_move_applied',
  },
  {
    name: 'CreateDirectory',
    tool: createDirectoryTool,
    input: { path: 'new-directory' },
    method: 'createDirectory',
    event: 'directory_create_applied',
  },
];

describe('file mutation cancellation before the native commit point', () => {
  for (const phase of ['read', 'lease'] as const) {
    it.each(mutations)(
      'stops $name during a pending ' + phase + ' without dispatch and releases ownership',
      async (mutation) => {
        const fixture = await setup(mutation);
        try {
          const barrier = deferred();
          const entered = deferred();
          if (phase === 'lease') {
            fixture.context.acquireWorkspaceWriter = async () => {
              entered.resolve();
              await barrier.promise;
              return fixture.release;
            };
          } else {
            const method = mutation.method === 'writeTextAtomic' ? 'readTextWithMetadata' : 'stat';
            const original = fixture.methods[method]!.bind(fixture.workspace);
            let waited = false;
            fixture.methods[method] = async (...args) => {
              const result = await original(...args);
              if (fixture.acquired() && !waited) {
                waited = true;
                entered.resolve();
                await barrier.promise;
              }
              return result;
            };
          }
          const running = execute(mutation.tool(), mutation.input, fixture.context);
          const rejected = expect(running).rejects.toMatchObject({ name: 'AbortError' });
          await entered.promise;
          fixture.abort.abort();
          expect(fixture.release).not.toHaveBeenCalled();
          barrier.resolve();
          await rejected;
          expect(fixture.dispatch).not.toHaveBeenCalled();
          expect(fixture.release).toHaveBeenCalledTimes(1);
          expect((await fixture.workspace.readTextWithMetadata(fixture.filePath)).content).toBe(
            'before',
          );
        } finally {
          await fixture.cleanup();
        }
      },
    );
  }

  it.each(mutations.filter((mutation) => mutation.method === 'writeTextAtomic'))(
    'stops $name during a pending intent checkpoint without dispatch',
    async (mutation) => {
      const fixture = await setup(mutation);
      try {
        const barrier = deferred();
        const entered = deferred();
        fixture.context.services.checkpointFileIntent = async () => {
          entered.resolve();
          await barrier.promise;
        };
        const running = execute(mutation.tool(), mutation.input, fixture.context);
        const rejected = expect(running).rejects.toMatchObject({ name: 'AbortError' });
        await entered.promise;
        fixture.abort.abort();
        barrier.resolve();
        await rejected;
        expect(fixture.dispatch).not.toHaveBeenCalled();
        expect(fixture.release).toHaveBeenCalledTimes(1);
        expect((await fixture.workspace.readTextWithMetadata(fixture.filePath)).content).toBe(
          'before',
        );
      } finally {
        await fixture.cleanup();
      }
    },
  );

  it.each(mutations)(
    'preserves the genuine applied $name result if Stop occurs after dispatch',
    async (mutation) => {
      const fixture = await setup(mutation);
      try {
        const barrier = deferred();
        const committed = deferred();
        fixture.dispatch.mockImplementation(async (...args) => {
          const result = await fixture.originalDispatch(...args);
          committed.resolve();
          await barrier.promise;
          return result;
        });
        const running = execute(mutation.tool(), mutation.input, fixture.context);
        await committed.promise;
        fixture.abort.abort();
        expect(fixture.release).not.toHaveBeenCalled();
        barrier.resolve();
        const { result, events } = await running;
        expect(result.isError).not.toBe(true);
        expect(events.filter((event) => event.type === mutation.event)).toHaveLength(1);
        expect(fixture.dispatch).toHaveBeenCalledTimes(1);
        expect(fixture.release).toHaveBeenCalledTimes(1);
        if (mutation.method === 'writeTextAtomic') {
          expect((await fixture.workspace.readTextWithMetadata(fixture.filePath)).content).toBe(
            'after',
          );
          expect(fixture.context.services.fileState.get(fixture.filePath)?.content).toBe('after');
        } else if (mutation.name === 'Delete' || mutation.name === 'Move') {
          expect((await fixture.workspace.stat(fixture.filePath)).exists).toBe(false);
          if (mutation.name === 'Move')
            expect(
              (
                await fixture.workspace.readTextWithMetadata(
                  await fixture.workspace.resolvePath('b.txt', fixture.cwd),
                )
              ).content,
            ).toBe('before');
        } else {
          expect(
            (
              await fixture.workspace.stat(
                await fixture.workspace.resolvePath('new-directory', fixture.cwd),
              )
            ).isDirectory,
          ).toBe(true);
        }
      } finally {
        await fixture.cleanup();
      }
    },
  );
});

async function setup(mutation: (typeof mutations)[number]) {
  const temp = await createTempWorkspace({ 'a.txt': 'before' });
  const container = createTestContainer({ cwd: temp.cwd, permissions: autoPermission() });
  await runTool(createReadTool(), { file_path: 'a.txt' }, container);
  const workspace = container.adapters.workspace;
  const methods = workspace as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  const originalDispatch = methods[mutation.method]!.bind(workspace);
  const dispatch = vi.fn(originalDispatch);
  methods[mutation.method] = dispatch;
  const release = vi.fn();
  let acquired = false;
  const context: ToolExecutionContext = {
    toolUseId: `cancel-${mutation.name}`,
    services: {
      sessionId: container.sessionId,
      cwd: temp.cwd,
      currentDirectory: temp.cwd,
      workspace,
      fileState: container.fileState,
      appState: container.appState,
      permissionChannel: container.permissionChannel,
      abortSignal: container.abortController.signal,
      planMode: container.planMode,
    },
    acquireWorkspaceWriter: async () => {
      acquired = true;
      return release;
    },
    runSubagent: async function* () {
      return '';
    },
  };
  return {
    workspace,
    methods,
    dispatch,
    originalDispatch,
    release,
    context,
    abort: container.abortController,
    acquired: () => acquired,
    filePath: await workspace.resolvePath('a.txt', temp.cwd),
    cwd: temp.cwd,
    cleanup: temp.cleanup,
  };
}

async function execute(tool: RuntimeTool, input: unknown, context: ToolExecutionContext) {
  const events: AgentStreamEvent[] = [];
  const iterator = tool.execute(input, context);
  while (true) {
    const step = await iterator.next();
    if (step.done) return { result: step.value, events };
    events.push(step.value);
  }
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
