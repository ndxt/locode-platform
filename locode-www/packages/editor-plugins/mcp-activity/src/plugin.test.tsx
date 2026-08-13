/* @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { createMcpActivityPlugin, MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND } from './plugin';
import type { McpActivityController } from './controller';

vi.mock('@shenbi/monaco-tools', () => ({ MonacoDiffContent: () => null }));

describe('MCP activity plugin', () => {
  it('keeps the Browser Agent bridge executable but hidden from the command palette', async () => {
    const ingestBrowserWorkspaceChange = vi.fn(async () => true);
    const controller = {
      ingestBrowserWorkspaceChange,
    } as unknown as McpActivityController;
    const manifest = createMcpActivityPlugin({ controller });
    const command = manifest.contributes?.commands?.find(
      (item) => item.id === MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND,
    );

    expect(command?.when).toBe('false');
    await expect(
      command?.execute({} as never, {
        operation: 'move',
        path: '/pages/new.page.json',
        previousPath: '/pages/old.page.json',
        fileId: 'page-1',
      }),
    ).resolves.toEqual({ handled: true });
    expect(ingestBrowserWorkspaceChange).toHaveBeenCalledWith({
      operation: 'move',
      path: '/pages/new.page.json',
      previousPath: '/pages/old.page.json',
      fileId: 'page-1',
    });
  });
});
