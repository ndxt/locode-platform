import { describe, expect, it, vi } from 'vitest';
import type { ToolExecutionContext } from '../packages/core/src/browser.js';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDirectoryTool } from '../packages/core/src/tools/file/createDirectoryTool.js';
import { createDeleteTool } from '../packages/core/src/tools/file/createDeleteTool.js';
import { createMoveTool } from '../packages/core/src/tools/file/createMoveTool.js';
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js';
import { createEditTool } from '../packages/core/src/tools/file/createEditTool.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import { commitAtomicTextWrite } from '../packages/core/src/tools/file/atomicTextWrite.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';
import {
  askPermission,
  autoPermission,
  createTempWorkspace,
  createTestContainer,
  runTool,
} from './helpers.js';

describe('file tools', () => {
  it.each(['Write', 'Edit'])(
    '%s distinguishes a workspace write from pending native persistence without replay',
    async (name) => {
      const workspace = await createTempWorkspace({ 'a.txt': 'original' });
      try {
        const container = createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission(),
        });
        const persistence = {
          syncStatus: 'pending',
          fileId: 'local-file',
          remoteId: 'native-file',
          nativeSaved: false,
          operations: [{ id: 'original-operation', state: 'retry', attempts: 1 }],
          guidance: 'Read the current snapshot; do not replay the original operation.',
        };
        const write = container.adapters.workspace.writeTextAtomic.bind(
          container.adapters.workspace,
        );
        const calls = vi.fn(async (...args: Parameters<typeof write>) => ({
          ...(await write(...args)),
          persistence,
        }));
        container.adapters.workspace.writeTextAtomic = calls;
        await runTool(createReadTool(), { file_path: 'a.txt' }, container);
        const { result } = await runTool(
          name === 'Write' ? createWriteTool() : createEditTool(),
          name === 'Write'
            ? { file_path: 'a.txt', content: 'updated' }
            : { file_path: 'a.txt', old_string: 'original', new_string: 'updated' },
          container,
        );
        expect(result.data).toMatchObject({ persistence });
        expect(result.content).toContain('pending');
        expect(result.content).toContain('original-operation');
        expect(result.content).not.toContain('written successfully');
        expect(result.content).not.toContain('updated successfully');
        expect(calls).toHaveBeenCalledOnce();
        expect(await readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).toBe('updated');
      } finally {
        await workspace.cleanup();
      }
    },
  );

  it('Read exposes one current persistence snapshot without writing or claiming completion', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'working' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd });
      const persistence = {
        syncStatus: 'error',
        fileId: 'local-file',
        nativeSaved: false,
        operations: [{ id: 'original-operation', state: 'failed', attempts: 1 }],
        errorCode: 'LOCODE_API_ID_INVALID',
        guidance: 'Inspect the original operation; do not replay.',
      };
      const read = container.adapters.workspace.readTextRange.bind(container.adapters.workspace);
      container.adapters.workspace.readTextRange = async (...args) => ({
        ...(await read(...args)),
        persistence,
      });
      const write = vi.spyOn(container.adapters.workspace, 'writeTextAtomic');
      const { result } = await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      expect(result.data).toMatchObject({ persistence });
      expect(result.content).toContain('original-operation');
      expect(write).not.toHaveBeenCalled();
      const fullPath = await container.adapters.workspace.resolvePath('a.txt', workspace.cwd);
      expect(container.fileState.get(fullPath)?.content).toBe('working');
      expect(await readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).toBe('working');
    } finally {
      await workspace.cleanup();
    }
  });

  it.each(['Edit', 'Write'])(
    'permits %s when an explicit line limit returns the entire file',
    async (name) => {
      const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree' });
      try {
        const container = createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission(),
        });
        await runTool(createReadTool(), { file_path: 'a.txt', offset: 1, limit: 100 }, container);
        const { result } = await runTool(
          name === 'Edit' ? createEditTool() : createWriteTool(),
          name === 'Edit'
            ? { file_path: 'a.txt', old_string: 'two', new_string: 'TWO' }
            : { file_path: 'a.txt', content: 'one\nTWO\nthree' },
          container,
        );
        expect(result.isError).not.toBe(true);
        await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
          'one\nTWO\nthree',
        );
      } finally {
        await workspace.cleanup();
      }
    },
  );

  it('does not treat an adapter-truncated whole-range response as a complete read', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const read = container.adapters.workspace.readTextRange.bind(container.adapters.workspace);
      container.adapters.workspace.readTextRange = async (...args) => ({
        ...(await read(...args)),
        truncated: true,
      });
      await runTool(createReadTool(), { file_path: 'a.txt', offset: 1, limit: 100 }, container);
      const { result } = await runTool(
        createWriteTool(),
        { file_path: 'a.txt', content: 'changed' },
        container,
      );
      expect(result.isError).toBe(true);
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
        'one\ntwo\nthree',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('recovers Write from disjoint reads through the advertised full Read call', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree' });
    try {
      const container = createTestContainer({
        cwd: workspace.cwd,
        permissions: autoPermission(),
      });
      await runTool(createReadTool(), { file_path: 'a.txt', offset: 1, limit: 2 }, container);
      await runTool(createReadTool(), { file_path: 'a.txt', offset: 3, limit: 1 }, container);
      const tool = createWriteTool();
      const input = { file_path: 'a.txt', content: 'one\nTWO\nthree' };
      const denied = await runTool(tool, input, container);
      expect(denied.result.errorCode).toBe('AGENT_FILE_READ_INCOMPLETE');
      expect(denied.result.content).toContain('omitting offset and limit');
      const recovery = denied.result.data as {
        nextRead: { toolName: string; input: { file_path: string } };
        writeAttempted: boolean;
      };
      expect(recovery.writeAttempted).toBe(false);
      expect(recovery.nextRead.toolName).toBe('Read');
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
        'one\ntwo\nthree',
      );
      await runTool(createReadTool(), recovery.nextRead.input, container);
      expect((await runTool(tool, input, container)).result.isError).not.toBe(true);
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
        'one\nTWO\nthree',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('reads offset and limit with line-numbered output', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd });
      const { events, result } = await runTool(
        createReadTool(),
        { file_path: 'a.txt', offset: 2, limit: 1 },
        container,
      );
      expect(result.content).toContain('2\ttwo');
      expect(events[0]).toMatchObject({
        type: 'file_read',
        startLine: 2,
        numLines: 1,
      });
      const fullPath = await container.adapters.workspace.resolvePath('a.txt', workspace.cwd);
      expect(container.fileState.get(fullPath)).toMatchObject({
        offset: 2,
        limit: 1,
        isPartialView: true,
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it.each(['partial', 'full then partial', 'disjoint partials'])(
    'edits after %s reads while preserving unread content',
    async (mode) => {
      const workspace = await createTempWorkspace({ 'a.txt': 'one\ntwo\nthree\n' });
      try {
        const container = createTestContainer({
          cwd: workspace.cwd,
          permissions: autoPermission(),
        });
        if (mode === 'full then partial')
          await runTool(createReadTool(), { file_path: 'a.txt' }, container);
        await runTool(createReadTool(), { file_path: 'a.txt', offset: 2, limit: 1 }, container);
        if (mode === 'disjoint partials')
          await runTool(createReadTool(), { file_path: 'a.txt', offset: 3, limit: 1 }, container);

        const { result } = await runTool(
          createEditTool(),
          { file_path: 'a.txt', old_string: 'two', new_string: 'TWO' },
          container,
        );

        expect(result.isError).not.toBe(true);
        await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
          'one\nTWO\nthree\n',
        );
      } finally {
        await workspace.cleanup();
      }
    },
  );

  it('requires a whole-file hash or version for partial-read Edit', async () => {
    const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'one\ntwo\nthree' });
    const readRange = workspace.readTextRange.bind(workspace);
    workspace.readTextRange = async (...args) => ({
      ...(await readRange(...args)),
      contentHash: undefined,
      version: undefined,
    });
    const commit = vi.spyOn(workspace, 'writeTextAtomic');
    const container = createTestContainer({ cwd: workspace.cwd(), permissions: autoPermission() });
    container.adapters.workspace = workspace;
    await runTool(createReadTool(), { file_path: 'a.txt', offset: 2, limit: 1 }, container);
    const { result } = await runTool(
      createEditTool(),
      { file_path: 'a.txt', old_string: 'two', new_string: 'TWO' },
      container,
    );
    expect(result.errorCode).toBe('AGENT_FILE_READ_INCOMPLETE');
    expect(commit).not.toHaveBeenCalled();
  });

  it('accepts a versioned partial-read Edit when the adapter has no range hash', async () => {
    const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'one\ntwo\nthree' });
    const readRange = workspace.readTextRange.bind(workspace);
    workspace.readTextRange = async (...args) => ({
      ...(await readRange(...args)),
      contentHash: undefined,
    });
    const container = createTestContainer({ cwd: workspace.cwd(), permissions: autoPermission() });
    container.adapters.workspace = workspace;
    await runTool(createReadTool(), { file_path: 'a.txt', offset: 2, limit: 1 }, container);
    const { result } = await runTool(
      createEditTool(),
      { file_path: 'a.txt', old_string: 'two', new_string: 'TWO' },
      container,
    );
    expect(result.isError).not.toBe(true);
    expect((await workspace.readTextWithMetadata('a.txt')).content).toBe('one\nTWO\nthree');
  });

  it('checks old_string uniqueness across unread content', async () => {
    const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'same\noutside\nsame' });
    const commit = vi.spyOn(workspace, 'writeTextAtomic');
    const container = createTestContainer({ cwd: workspace.cwd(), permissions: autoPermission() });
    container.adapters.workspace = workspace;
    await runTool(createReadTool(), { file_path: 'a.txt', offset: 1, limit: 1 }, container);
    const { result } = await runTool(
      createEditTool(),
      { file_path: 'a.txt', old_string: 'same', new_string: 'next' },
      container,
    );
    expect(result.content).toContain('Found 2 matches');
    expect(commit).not.toHaveBeenCalled();
  });

  it.each(['after Read', 'during permission'])(
    'rejects changes outside a partial read %s without overwriting them',
    async (phase) => {
      const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'old\noutside\n' });
      const write = workspace.writeTextAtomic.bind(workspace);
      const commit = vi.spyOn(workspace, 'writeTextAtomic');
      const container = createTestContainer({ cwd: workspace.cwd(), permissions: askPermission() });
      container.adapters.workspace = workspace;
      await runTool(createReadTool(), { file_path: 'a.txt', offset: 1, limit: 1 }, container);
      if (phase === 'after Read') await write('a.txt', 'old\nexternal change\n', {});
      const { result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
        async (event) => {
          if (event.type !== 'permission_request') return;
          await write('a.txt', 'old\nexternal change\n', {});
          await container.permissionChannel.resolve(event.requestId, { behavior: 'allow' });
        },
      );
      expect(result.content).toContain(
        phase === 'after Read' ? 'modified since read' : 'changed while waiting',
      );
      expect(commit).not.toHaveBeenCalled();
      expect((await workspace.readTextWithMetadata('a.txt')).content).toBe(
        'old\nexternal change\n',
      );
    },
  );

  it.each(['after Read', 'during permission'])(
    'edits a partial read when only metadata advances %s',
    async (phase) => {
      const content = 'old\noutside\n';
      const workspace = createMemoryWorkspaceAdapter({ 'a.txt': content });
      const write = workspace.writeTextAtomic.bind(workspace);
      const container = createTestContainer({ cwd: workspace.cwd(), permissions: askPermission() });
      container.adapters.workspace = workspace;
      await runTool(createReadTool(), { file_path: 'a.txt', offset: 1, limit: 1 }, container);
      if (phase === 'after Read') await write('a.txt', content, {});
      const { result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
        async (event) => {
          if (event.type !== 'permission_request') return;
          await write('a.txt', content, {});
          await container.permissionChannel.resolve(event.requestId, { behavior: 'allow' });
        },
      );
      expect(result.isError).not.toBe(true);
      expect((await workspace.readTextWithMetadata('a.txt')).content).toBe('new\noutside\n');
    },
  );

  it('rejects edit before read and missing or ambiguous old_string', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'same\nsame\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd });
      const edit = createEditTool();

      const notRead = await runTool(
        edit,
        { file_path: 'a.txt', old_string: 'same', new_string: 'next' },
        container,
      );
      expect(notRead.result.isError).toBe(true);
      expect(notRead.result.content).toContain('has not been read');

      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const missing = await runTool(
        edit,
        { file_path: 'a.txt', old_string: 'absent', new_string: 'next' },
        container,
      );
      expect(missing.result.isError).toBe(true);
      expect(missing.result.content).toContain('not found');

      const ambiguous = await runTool(
        edit,
        { file_path: 'a.txt', old_string: 'same', new_string: 'next' },
        container,
      );
      expect(ambiguous.result.isError).toBe(true);
      expect(ambiguous.result.content).toContain('Found 2 matches');
    } finally {
      await workspace.cleanup();
    }
  });

  it('supports replace_all edit and emits preview, permission, and applied events', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'same\nsame\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const { events, result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'same', new_string: 'next', replace_all: true },
        container,
      );

      expect(result.isError).toBeUndefined();
      expect(events.map((event) => event.type)).toEqual([
        'file_edit_preview',
        'permission_request',
        'permission_resolved',
        'file_edit_applied',
      ]);
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
        'next\nnext\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('refreshes file read state from the workspace after successful edits', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'first\nsecond\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const adapter = container.adapters.workspace;
      const readTextWithMetadata = adapter.readTextWithMetadata.bind(adapter);
      const writeTextAtomic = adapter.writeTextAtomic.bind(adapter);
      let readVersion = 0;
      container.adapters.workspace = {
        ...adapter,
        async readTextWithMetadata(input) {
          const file = await readTextWithMetadata(input);
          if (!file.exists) return file;
          readVersion += 1;
          return { ...file, version: `read:${readVersion}` };
        },
        async writeTextAtomic(input, content, options) {
          const result = await writeTextAtomic(input, content, options);
          return { ...result, version: `write:${result.contentHash ?? result.mtimeMs}` };
        },
      };

      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const first = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'first', new_string: 'FIRST' },
        container,
      );
      const second = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'second', new_string: 'SECOND' },
        container,
      );

      expect(first.result.isError).toBeUndefined();
      expect(second.result.isError).toBeUndefined();
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe(
        'FIRST\nSECOND\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('emits localized edit hunks for small replacements in larger files', async () => {
    const content = [
      ...Array.from({ length: 20 }, (_, index) => `before ${index + 1}`),
      'target = old',
      ...Array.from({ length: 20 }, (_, index) => `after ${index + 1}`),
      '',
    ].join('\n');
    const workspace = await createTempWorkspace({ 'a.txt': content });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const { events } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'target = old', new_string: 'target = new' },
        container,
      );
      const preview = events.find((event) => event.type === 'file_edit_preview');

      expect(preview?.structuredPatch).toHaveLength(1);
      expect(preview?.structuredPatch[0]?.lines).toEqual([
        ' before 18',
        ' before 19',
        ' before 20',
        '-target = old',
        '+target = new',
        ' after 1',
        ' after 2',
        ' after 3',
      ]);
    } finally {
      await workspace.cleanup();
    }
  });

  it('emits localized edit hunks for appending at the end of a file', async () => {
    const content = [
      ...Array.from({ length: 30 }, (_, index) => `line ${index + 1}`),
      'export default app',
      '',
    ].join('\n');
    const workspace = await createTempWorkspace({ 'a.txt': content });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const { events } = await runTool(
        createEditTool(),
        {
          file_path: 'a.txt',
          old_string: 'export default app',
          new_string: 'export default app\nconsole.log("ready")',
        },
        container,
      );
      const preview = events.find((event) => event.type === 'file_edit_preview');

      expect(preview?.structuredPatch).toHaveLength(1);
      expect(preview?.structuredPatch[0]?.lines).toEqual([
        ' line 29',
        ' line 30',
        ' export default app',
        '+console.log("ready")',
      ]);
    } finally {
      await workspace.cleanup();
    }
  });

  it('preserves ampersands and dollar signs in structured edit hunks', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'const value = "a & $b"\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const { events } = await runTool(
        createEditTool(),
        {
          file_path: 'a.txt',
          old_string: 'const value = "a & $b"',
          new_string: 'const value = "a & $c"',
        },
        container,
      );
      const preview = events.find((event) => event.type === 'file_edit_preview');

      expect(preview?.structuredPatch[0]?.lines).toContain('-const value = "a & $b"');
      expect(preview?.structuredPatch[0]?.lines).toContain('+const value = "a & $c"');
      expect(preview?.structuredPatch[0]?.lines.join('\n')).not.toContain('TOKEN');
    } finally {
      await workspace.cleanup();
    }
  });

  it('denies edits through event-driven permission resolution', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'old\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: askPermission() });
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      const { events, result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
        async (event) => {
          if (event.type === 'permission_request') {
            await container.permissionChannel.resolve(event.requestId, {
              behavior: 'deny',
              message: 'no',
            });
          }
        },
      );

      expect(events.some((event) => event.type === 'permission_request')).toBe(true);
      expect(result.isError).toBe(true);
      expect(result.content).toBe('no');
      await expect(readFile(path.join(workspace.cwd, 'a.txt'), 'utf8')).resolves.toBe('old\n');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects stale edit commits', async () => {
    const workspace = await createTempWorkspace({ 'a.txt': 'old\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      await new Promise((resolve) => setTimeout(resolve, 30));
      await writeFile(path.join(workspace.cwd, 'a.txt'), 'changed\n', 'utf8');
      const { result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
      );
      expect(result.isError).toBe(true);
      expect(result.content).toContain('modified since read');
    } finally {
      await workspace.cleanup();
    }
  });

  it.each([
    ['after Read', 'version'],
    ['after Read', 'mtime'],
    ['during permission', 'version'],
    ['during permission', 'mtime'],
  ])('edits unchanged content %s when only %s advances', async (phase, metadata) => {
    const content = 'old\nunchanged\n';
    const workspace = createMemoryWorkspaceAdapter({ 'a.txt': content });
    const readMetadata = workspace.readTextWithMetadata.bind(workspace);
    const readRange = workspace.readTextRange.bind(workspace);
    const write = workspace.writeTextAtomic.bind(workspace);
    workspace.readTextWithMetadata = async (filePath) => {
      const file = await readMetadata(filePath);
      return {
        ...file,
        contentHash: undefined,
        version: metadata === 'mtime' ? undefined : file.version,
      };
    };
    workspace.readTextRange = async (...args) => {
      const range = await readRange(...args);
      return { ...range, version: metadata === 'mtime' ? undefined : range.version };
    };
    const commit = vi.spyOn(workspace, 'writeTextAtomic');
    const container = createTestContainer({ cwd: workspace.cwd(), permissions: askPermission() });
    container.adapters.workspace = workspace;
    await runTool(createReadTool(), { file_path: 'a.txt' }, container);
    if (phase === 'after Read') await write('a.txt', content, {});
    let latest: Awaited<ReturnType<typeof workspace.readTextWithMetadata>> | undefined;

    const { result } = await runTool(
      createEditTool(),
      { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
      container,
      async (event) => {
        if (event.type !== 'permission_request') return;
        if (phase === 'during permission') await write('a.txt', content, {});
        latest = await workspace.readTextWithMetadata('a.txt');
        await container.permissionChannel.resolve(event.requestId, { behavior: 'allow' });
      },
    );

    expect(result.isError).not.toBe(true);
    expect(commit).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledWith('/workspace/a.txt', 'new\nunchanged\n', {
      encoding: latest!.encoding,
      lineEndings: latest!.lineEndings,
      expectedMtimeMs: latest!.mtimeMs,
      expectedContentHash: latest!.contentHash,
      expectedVersion: latest!.version,
      expectedExists: true,
      createDirs: true,
    });
    expect((await readMetadata('a.txt')).content).toBe('new\nunchanged\n');
  });

  it.each(['after Read', 'during permission', 'deleted during permission'])(
    'rejects changed content %s even when metadata and old_string still match',
    async (phase) => {
      const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'old\nunchanged\n' });
      const readMetadata = workspace.readTextWithMetadata.bind(workspace);
      const readRange = workspace.readTextRange.bind(workspace);
      const write = workspace.writeTextAtomic.bind(workspace);
      workspace.readTextWithMetadata = async (filePath) => ({
        ...(await readMetadata(filePath)),
        contentHash: undefined,
        version: 'same-version',
        mtimeMs: 1,
      });
      workspace.readTextRange = async (...args) => ({
        ...(await readRange(...args)),
        version: 'same-version',
        mtimeMs: 1,
      });
      const commit = vi.spyOn(workspace, 'writeTextAtomic');
      const container = createTestContainer({ cwd: workspace.cwd(), permissions: askPermission() });
      container.adapters.workspace = workspace;
      await runTool(createReadTool(), { file_path: 'a.txt' }, container);
      if (phase === 'after Read') await write('a.txt', 'old\nexternal change\n', {});

      const { result } = await runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
        async (event) => {
          if (event.type !== 'permission_request') return;
          if (phase === 'during permission') await write('a.txt', 'old\nexternal change\n', {});
          if (phase === 'deleted during permission') await workspace.deleteFile!('a.txt', {});
          await container.permissionChannel.resolve(event.requestId, { behavior: 'allow' });
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content).toContain(
        phase === 'after Read' ? 'modified since read' : 'changed while waiting',
      );
      if (phase !== 'after Read') expect(result.errorCode).toBe('AGENT_WRITE_CONFLICT');
      expect(commit).not.toHaveBeenCalled();
      const current = await readMetadata('a.txt');
      if (phase === 'deleted during permission') expect(current.exists).toBe(false);
      else expect(current.content).toBe('old\nexternal change\n');
    },
  );

  it.each(['full', 'partial'])('keeps atomic CAS protection after a %s Edit read', async (mode) => {
    const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'old\nunchanged\n' });
    const write = workspace.writeTextAtomic.bind(workspace);
    const container = createTestContainer({ cwd: workspace.cwd(), permissions: autoPermission() });
    container.adapters.workspace = workspace;
    await runTool(
      createReadTool(),
      { file_path: 'a.txt', ...(mode === 'partial' ? { offset: 1, limit: 1 } : {}) },
      container,
    );
    const latest = await workspace.readTextWithMetadata('a.txt');
    const commit = vi.spyOn(workspace, 'writeTextAtomic').mockImplementation(async (...args) => {
      await write('a.txt', 'old\nexternal change\n', {});
      return write(...args);
    });

    await expect(
      runTool(
        createEditTool(),
        { file_path: 'a.txt', old_string: 'old', new_string: 'new' },
        container,
      ),
    ).rejects.toThrow('File has changed since it was read.');
    expect(commit).toHaveBeenCalledWith(
      '/workspace/a.txt',
      'new\nunchanged\n',
      expect.objectContaining({
        expectedMtimeMs: latest.mtimeMs,
        expectedContentHash: latest.contentHash,
        expectedVersion: latest.version,
        expectedExists: true,
      }),
    );
    expect((await workspace.readTextWithMetadata('a.txt')).content).toBe('old\nexternal change\n');
  });

  it('creates files and requires read before overwriting existing files', async () => {
    const workspace = await createTempWorkspace({ 'existing.txt': 'before' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const write = createWriteTool();
      const created = await runTool(
        write,
        { file_path: 'new.txt', content: 'new content' },
        container,
      );
      expect(created.result.isError).toBeUndefined();
      await expect(readFile(path.join(workspace.cwd, 'new.txt'), 'utf8')).resolves.toBe(
        'new content',
      );

      const overwriteWithoutRead = await runTool(
        write,
        { file_path: 'existing.txt', content: 'after' },
        container,
      );
      expect(overwriteWithoutRead.result.isError).toBe(true);
      expect(overwriteWithoutRead.result.content).toContain('has not been read');

      await runTool(createReadTool(), { file_path: 'existing.txt' }, container);
      const overwritten = await runTool(
        write,
        { file_path: 'existing.txt', content: 'after' },
        container,
      );
      expect(overwritten.result.isError).toBeUndefined();
      await expect(readFile(path.join(workspace.cwd, 'existing.txt'), 'utf8')).resolves.toBe(
        'after',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('waits for Write permission before acquiring the short workspace lease', async () => {
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: askPermission() });
      const releaseWriter = vi.fn();
      const acquireWorkspaceWriter = vi.fn(async () => releaseWriter);
      const context: ToolExecutionContext = {
        services: {
          sessionId: container.sessionId,
          cwd: container.cwd,
          currentDirectory: container.currentDirectory,
          workspace: container.adapters.workspace,
          permissionChannel: container.permissionChannel,
          appState: container.appState,
          fileState: container.fileState,
          abortSignal: container.abortController.signal,
          planMode: container.planMode,
        },
        toolUseId: 'write-after-permission',
        runSubagent: async function* () {
          yield* [];
          return '';
        },
        acquireWorkspaceWriter,
      };
      const iterator = createWriteTool().execute(
        { file_path: 'after-permission.txt', content: 'approved' },
        context,
      );

      const requested = await iterator.next();
      expect(requested.value).toMatchObject({ type: 'permission_request', toolName: 'Write' });
      expect(acquireWorkspaceWriter).not.toHaveBeenCalled();
      const requestId = (requested.value as { requestId: string }).requestId;
      await container.permissionChannel.resolve(requestId, { behavior: 'allow' });

      const resolved = await iterator.next();
      expect(resolved.value).toMatchObject({ type: 'permission_resolved' });
      expect(acquireWorkspaceWriter).not.toHaveBeenCalled();
      const applied = await iterator.next();
      expect(applied.value).toMatchObject({ type: 'file_write_applied' });
      expect(acquireWorkspaceWriter).toHaveBeenCalledTimes(1);
      // The lease covers only the atomic mutation. A slow event consumer must
      // not keep another writer blocked after the write has completed.
      expect(releaseWriter).toHaveBeenCalledTimes(1);
      const completed = await iterator.next();
      expect(completed.done).toBe(true);
      expect(releaseWriter).toHaveBeenCalledTimes(1);
    } finally {
      await workspace.cleanup();
    }
  });

  it('reports post-write refresh warnings without turning a durable atomic write into a failure', async () => {
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const adapter = container.adapters.workspace;
      const fullPath = await adapter.resolvePath('post-write.txt', workspace.cwd);
      const expected = await adapter.readTextWithMetadata(fullPath);
      const readTextWithMetadata = adapter.readTextWithMetadata.bind(adapter);
      let commitReads = 0;
      const result = await commitAtomicTextWrite(
        {
          abortSignal: container.abortController.signal,
          workspace: {
            ...adapter,
            async readTextWithMetadata(input) {
              commitReads += 1;
              if (commitReads === 2) throw new Error('simulated cache refresh failure');
              return readTextWithMetadata(input);
            },
          },
          fileState: container.fileState,
          async activateSkillsForPaths() {
            throw new Error('simulated skill refresh failure');
          },
        },
        {
          filePath: fullPath,
          content: 'durable content',
          expected,
          toolUseId: 'post-write-warning',
          conflictMessage: 'conflict',
        },
      );

      expect(result).toMatchObject({
        ok: true,
        postWriteWarnings: [
          { code: 'FILE_STATE_REFRESH_FAILED' },
          { code: 'SKILL_REFRESH_FAILED' },
        ],
      });
      await expect(readFile(fullPath, 'utf8')).resolves.toBe('durable content');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects a full-file write when the file changed after the prior read', async () => {
    const workspace = await createTempWorkspace({ 'existing.txt': 'before' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(createReadTool(), { file_path: 'existing.txt' }, container);
      await writeFile(path.join(workspace.cwd, 'existing.txt'), 'changed elsewhere', 'utf8');

      const { result } = await runTool(
        createWriteTool(),
        { file_path: 'existing.txt', content: 'stale overwrite' },
        container,
      );

      expect(result).toMatchObject({ isError: true, errorCode: 'AGENT_WRITE_CONFLICT' });
      expect(result.content).toContain('changed after it was read');
      await expect(readFile(path.join(workspace.cwd, 'existing.txt'), 'utf8')).resolves.toBe(
        'changed elsewhere',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('creates empty directories after permission approval', async () => {
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const { events, result } = await runTool(
        createDirectoryTool(),
        { path: 'empty/nested' },
        container,
      );

      expect(result.isError).toBeUndefined();
      expect(events.map((event) => event.type)).toEqual([
        'permission_request',
        'permission_resolved',
        'directory_create_applied',
      ]);
      expect(events[0]).toMatchObject({
        type: 'permission_request',
        toolName: 'CreateDirectory',
        message: expect.stringContaining('Create directory'),
      });
      expect((await stat(path.join(workspace.cwd, 'empty', 'nested'))).isDirectory()).toBe(true);

      const repeated = await runTool(createDirectoryTool(), { path: 'empty/nested' }, container);
      expect(repeated.result.isError).toBeUndefined();
      expect(repeated.result.content).toContain('already exists');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects directory creation in plan mode', async () => {
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      container.appState.set((prev) => ({ ...prev, permissionMode: 'plan' }));

      const { result } = await runTool(
        createDirectoryTool(),
        { path: 'planned-directory' },
        container,
      );

      expect(result.isError).toBe(true);
      expect(result.content).toContain('Plan mode');
      await expect(stat(path.join(workspace.cwd, 'planned-directory'))).rejects.toThrow();
    } finally {
      await workspace.cleanup();
    }
  });

  it('reports unsupported workspace adapters for directory creation', async () => {
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      container.adapters.workspace = {
        ...container.adapters.workspace,
        createDirectory: undefined,
      };

      const { result } = await runTool(createDirectoryTool(), { path: 'unsupported' }, container);

      expect(result.isError).toBe(true);
      expect(result.content).toContain('does not support creating directories');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects overwriting an existing file after only a partial read', async () => {
    const workspace = await createTempWorkspace({ 'existing.txt': 'one\ntwo\nthree\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      await runTool(
        createReadTool(),
        { file_path: 'existing.txt', offset: 1, limit: 1 },
        container,
      );

      const { result } = await runTool(
        createWriteTool(),
        { file_path: 'existing.txt', content: 'after' },
        container,
      );

      expect(result.isError).toBe(true);
      expect(result.content).toContain('partially read');
      await expect(readFile(path.join(workspace.cwd, 'existing.txt'), 'utf8')).resolves.toBe(
        'one\ntwo\nthree\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('deletes files after permission approval', async () => {
    const workspace = await createTempWorkspace({ 'remove.txt': 'delete me\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const { events, result } = await runTool(
        createDeleteTool(),
        { file_path: 'remove.txt' },
        container,
      );

      expect(result.isError).toBeUndefined();
      expect(events.map((event) => event.type)).toEqual([
        'permission_request',
        'permission_resolved',
        'file_delete_applied',
      ]);
      expect(events[0]).toMatchObject({
        type: 'permission_request',
        toolName: 'Delete',
        preview: expect.objectContaining({ kind: 'file', recursive: false }),
      });
      await expect(readFile(path.join(workspace.cwd, 'remove.txt'), 'utf8')).rejects.toThrow();
    } finally {
      await workspace.cleanup();
    }
  });

  it('keeps files when delete permission is denied', async () => {
    const workspace = await createTempWorkspace({ 'keep.txt': 'keep\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: askPermission() });
      const { result } = await runTool(
        createDeleteTool(),
        { file_path: 'keep.txt' },
        container,
        async (event) => {
          if (event.type === 'permission_request') {
            await container.permissionChannel.resolve(event.requestId, {
              behavior: 'deny',
              message: 'no delete',
            });
          }
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content).toBe('no delete');
      await expect(readFile(path.join(workspace.cwd, 'keep.txt'), 'utf8')).resolves.toBe('keep\n');
    } finally {
      await workspace.cleanup();
    }
  });

  it('requires explicit recursive deletion for directories', async () => {
    const workspace = await createTempWorkspace();
    try {
      await mkdir(path.join(workspace.cwd, 'nested'), { recursive: true });
      await writeFile(path.join(workspace.cwd, 'nested', 'item.txt'), 'inside\n', 'utf8');
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });

      const withoutRecursive = await runTool(
        createDeleteTool(),
        { file_path: 'nested' },
        container,
      );
      expect(withoutRecursive.result.isError).toBe(true);
      expect(withoutRecursive.result.content).toContain('recursive');
      await expect(readFile(path.join(workspace.cwd, 'nested', 'item.txt'), 'utf8')).resolves.toBe(
        'inside\n',
      );

      const deleted = await runTool(
        createDeleteTool(),
        { file_path: 'nested', recursive: true },
        container,
      );
      expect(deleted.result.isError).toBeUndefined();
      expect(deleted.events.at(-1)).toMatchObject({
        type: 'file_delete_applied',
        isDirectory: true,
        recursive: true,
      });
      await expect(
        readFile(path.join(workspace.cwd, 'nested', 'item.txt'), 'utf8'),
      ).rejects.toThrow();
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects dangerous delete targets', async () => {
    const workspace = await createTempWorkspace({ 'safe.txt': 'safe\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });

      const rootDelete = await runTool(
        createDeleteTool(),
        { file_path: workspace.cwd, recursive: true },
        container,
      );
      expect(rootDelete.result.isError).toBe(true);
      expect(rootDelete.result.content).toContain('workspace root');

      const ancestorDelete = await runTool(
        createDeleteTool(),
        { file_path: path.dirname(workspace.cwd), recursive: true },
        container,
      );
      expect(ancestorDelete.result.isError).toBe(true);
      expect(ancestorDelete.result.content).toContain('workspace root');

      const globDelete = await runTool(createDeleteTool(), { file_path: '*.txt' }, container);
      expect(globDelete.result.isError).toBe(true);
      expect(globDelete.result.content).toContain('Glob patterns');

      await expect(readFile(path.join(workspace.cwd, 'safe.txt'), 'utf8')).resolves.toBe('safe\n');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects deletes in plan mode', async () => {
    const workspace = await createTempWorkspace({ 'planned.txt': 'still here\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      container.appState.set((prev) => ({ ...prev, permissionMode: 'plan' }));

      const { result } = await runTool(createDeleteTool(), { file_path: 'planned.txt' }, container);

      expect(result.isError).toBe(true);
      expect(result.content).toContain('Plan mode');
      await expect(readFile(path.join(workspace.cwd, 'planned.txt'), 'utf8')).resolves.toBe(
        'still here\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('moves and renames files after permission approval', async () => {
    const workspace = await createTempWorkspace({ 'old.txt': 'move me\n' });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const { events, result } = await runTool(
        createMoveTool(),
        { source_path: 'old.txt', destination_path: 'renamed.txt' },
        container,
      );

      expect(result.isError).toBeUndefined();
      expect(events.map((event) => event.type)).toEqual([
        'permission_request',
        'permission_resolved',
        'file_move_applied',
      ]);
      expect(events[0]).toMatchObject({
        type: 'permission_request',
        toolName: 'Move',
        preview: expect.objectContaining({ kind: 'move', mode: 'rename', overwrite: false }),
      });
      expect(events.at(-1)).toMatchObject({
        type: 'file_move_applied',
        sourcePath: path.join(workspace.cwd, 'old.txt'),
        destinationPath: path.join(workspace.cwd, 'renamed.txt'),
        sourceIsDirectory: false,
      });
      await expect(readFile(path.join(workspace.cwd, 'old.txt'), 'utf8')).rejects.toThrow();
      await expect(readFile(path.join(workspace.cwd, 'renamed.txt'), 'utf8')).resolves.toBe(
        'move me\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('moves directories and preserves child files', async () => {
    const workspace = await createTempWorkspace();
    try {
      await mkdir(path.join(workspace.cwd, 'src', 'nested'), { recursive: true });
      await mkdir(path.join(workspace.cwd, 'dest'), { recursive: true });
      await writeFile(path.join(workspace.cwd, 'src', 'nested', 'item.txt'), 'inside\n', 'utf8');
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });

      const { events, result } = await runTool(
        createMoveTool(),
        { source_path: 'src', destination_path: 'dest/src' },
        container,
      );

      expect(result.isError).toBeUndefined();
      expect(events.at(-1)).toMatchObject({
        type: 'file_move_applied',
        sourceIsDirectory: true,
        destinationPath: path.join(workspace.cwd, 'dest', 'src'),
      });
      await expect(
        readFile(path.join(workspace.cwd, 'src', 'nested', 'item.txt'), 'utf8'),
      ).rejects.toThrow();
      await expect(
        readFile(path.join(workspace.cwd, 'dest', 'src', 'nested', 'item.txt'), 'utf8'),
      ).resolves.toBe('inside\n');
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects unsafe move requests before changing files', async () => {
    const workspace = await createTempWorkspace({
      'source.txt': 'source\n',
      'exists.txt': 'exists\n',
    });
    try {
      const container = createTestContainer({ cwd: workspace.cwd, permissions: autoPermission() });
      const move = createMoveTool();

      const existingDestination = await runTool(
        move,
        { source_path: 'source.txt', destination_path: 'exists.txt' },
        container,
      );
      expect(existingDestination.result.isError).toBe(true);
      expect(existingDestination.result.content).toContain('destination path already exists');

      const rootMove = await runTool(
        move,
        { source_path: workspace.cwd, destination_path: path.join(workspace.cwd, 'moved-root') },
        container,
      );
      expect(rootMove.result.isError).toBe(true);
      expect(rootMove.result.content).toContain('workspace root');

      const globMove = await runTool(
        move,
        { source_path: '*.txt', destination_path: 'out.txt' },
        container,
      );
      expect(globMove.result.isError).toBe(true);
      expect(globMove.result.content).toContain('Glob patterns');

      const hiddenContextMove = await runTool(
        move,
        {
          source_path: '__db_resource__svc__context.db.json',
          destination_path: 'context.db.json',
        },
        container,
      );
      expect(hiddenContextMove.result.isError).toBe(true);
      expect(hiddenContextMove.result.content).toContain('hidden DB AI context');

      await mkdir(path.join(workspace.cwd, 'nested'), { recursive: true });
      const descendantMove = await runTool(
        move,
        { source_path: 'nested', destination_path: 'nested/child' },
        container,
      );
      expect(descendantMove.result.isError).toBe(true);
      expect(descendantMove.result.content).toContain('descendants');

      await expect(readFile(path.join(workspace.cwd, 'source.txt'), 'utf8')).resolves.toBe(
        'source\n',
      );
      await expect(readFile(path.join(workspace.cwd, 'exists.txt'), 'utf8')).resolves.toBe(
        'exists\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects moves in plan mode and unsupported adapters', async () => {
    const workspace = await createTempWorkspace({ 'planned.txt': 'still here\n' });
    try {
      const planContainer = createTestContainer({
        cwd: workspace.cwd,
        permissions: autoPermission(),
      });
      planContainer.appState.set((prev) => ({ ...prev, permissionMode: 'plan' }));

      const planMove = await runTool(
        createMoveTool(),
        { source_path: 'planned.txt', destination_path: 'renamed.txt' },
        planContainer,
      );
      expect(planMove.result.isError).toBe(true);
      expect(planMove.result.content).toContain('Plan mode');

      const unsupportedContainer = createTestContainer({
        cwd: workspace.cwd,
        permissions: autoPermission(),
      });
      unsupportedContainer.adapters.workspace = {
        ...unsupportedContainer.adapters.workspace,
        movePath: undefined,
      };
      const unsupportedMove = await runTool(
        createMoveTool(),
        { source_path: 'planned.txt', destination_path: 'renamed.txt' },
        unsupportedContainer,
      );
      expect(unsupportedMove.result.isError).toBe(true);
      expect(unsupportedMove.result.content).toContain('does not support moving or renaming');
      await expect(readFile(path.join(workspace.cwd, 'planned.txt'), 'utf8')).resolves.toBe(
        'still here\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });
});
