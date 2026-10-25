import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createNodeWorkspaceAdapter,
  isSameWorkspacePath,
} from '../packages/node/src/adapters/workspace.js';
import { createTempWorkspace } from './helpers.js';

describe('Node workspace adapter', () => {
  it.each([
    { name: 'in-memory', content: '\ufeffone\r\ntwo\r\nthree', selected: 'two' },
    {
      name: 'streaming',
      // Split CRLF at the stream's 64KiB boundary; retain the BOM in the whole-file hash.
      content: '\ufeff' + 'x'.repeat(65_532) + '\r\n中文🙂\r\n' + 'y'.repeat(10 * 1024 * 1024),
      selected: '中文🙂',
    },
  ])(
    'binds a $name partial range to the normalized whole-file hash',
    async ({ name, content, selected }) => {
      const workspace = await createTempWorkspace({ 'snapshot.txt': content });
      try {
        const adapter = createNodeWorkspaceAdapter(workspace.cwd);
        const range = await adapter.readTextRange('snapshot.txt', { offsetLine: 2, limitLines: 1 });
        const full = await adapter.readTextWithMetadata('snapshot.txt');
        expect(range.content).toBe(selected);
        expect(full.contentHash).toBeTruthy();
        expect(range.contentHash).toBe(full.contentHash);
        if (name === 'streaming') {
          const truncated = await adapter.readTextRange('snapshot.txt', {
            offsetLine: 2,
            limitLines: 1,
            maxBytes: 1,
          });
          expect(truncated.truncated).toBe(true);
          expect(truncated.contentHash).toBeUndefined();
        }
      } finally {
        await workspace.cleanup();
      }
    },
  );

  it('compares paths case-insensitively on Windows only', () => {
    expect(isSameWorkspacePath('Plan.md', 'plan.md', 'win32')).toBe(true);
    expect(isSameWorkspacePath('Plan.md', 'plan.md', 'linux')).toBe(false);
  });

  it('falls back to filesystem glob without ripgrep', async () => {
    const workspace = await createTempWorkspace();
    try {
      await mkdir(path.join(workspace.cwd, 'src'), { recursive: true });
      await mkdir(path.join(workspace.cwd, 'node_modules', 'pkg'), { recursive: true });
      await writeFile(path.join(workspace.cwd, 'src', 'alpha.ts'), 'alpha', 'utf8');
      await writeFile(path.join(workspace.cwd, 'src', 'beta.txt'), 'beta', 'utf8');
      await writeFile(
        path.join(workspace.cwd, 'node_modules', 'pkg', 'ignored.ts'),
        'ignored',
        'utf8',
      );

      const adapter = createNodeWorkspaceAdapter(workspace.cwd, { useRipgrep: false });
      const matches = await adapter.glob('**/*.ts');

      expect(matches).toEqual(['src/alpha.ts']);
    } finally {
      await workspace.cleanup();
    }
  });

  it('falls back to filesystem grep without ripgrep and skips binary files', async () => {
    const workspace = await createTempWorkspace();
    try {
      await mkdir(path.join(workspace.cwd, 'notes'), { recursive: true });
      await writeFile(
        path.join(workspace.cwd, 'notes', 'one.txt'),
        'alpha\nNeedle line\nomega',
        'utf8',
      );
      await writeFile(path.join(workspace.cwd, 'notes', 'two.txt'), 'another needle here', 'utf8');
      await writeFile(path.join(workspace.cwd, 'notes', 'binary.txt'), Buffer.from([0, 1, 2, 3]));

      const adapter = createNodeWorkspaceAdapter(workspace.cwd, { useRipgrep: false });
      const matches = await adapter.grep('needle', { include: 'notes/*.txt', maxMatches: 2 });

      expect(matches).toEqual([
        { path: 'notes/one.txt', line: 2, text: 'Needle line' },
        { path: 'notes/two.txt', line: 1, text: 'another needle here' },
      ]);
    } finally {
      await workspace.cleanup();
    }
  });
});
