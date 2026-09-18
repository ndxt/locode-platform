/* @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import {
  createMcpActivityPlugin,
  MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND,
  MCP_ACTIVITY_RECORD_LOCAL_COMMAND,
} from './plugin';
import type { McpActivityController } from './controller';

vi.mock('@shenbi/monaco-tools', () => ({ MonacoDiffContent: () => null }));

describe('MCP activity plugin', () => {
  it('keeps the Browser Agent bridge executable but hidden from the command palette', async () => {
    const ingestBrowserWorkspaceChange = vi.fn(async () => true);
    const controller = {
      ingestBrowserWorkspaceChange,
    } as unknown as McpActivityController;
    const manifest = createMcpActivityPlugin({ controller, showActivityPanel: false });
    expect(manifest.contributes?.activityBarItems).toEqual([]);
    expect(manifest.contributes?.primaryPanels).toEqual([]);
    expect(manifest.contributes?.workbenchViews?.map((view) => view.id)).toContain(
      'mcp-activity.conflict-diff',
    );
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

  it('records target-free successful Browser Agent activities through a hidden command', async () => {
    const recordLocalActivity = vi.fn();
    const controller = { recordLocalActivity } as unknown as McpActivityController;
    const manifest = createMcpActivityPlugin({ controller });
    const command = manifest.contributes?.commands?.find(
      (item) => item.id === MCP_ACTIVITY_RECORD_LOCAL_COMMAND,
    );

    expect(command?.when).toBe('false');
    await expect(
      command?.execute({} as never, {
        operationId: 'agent:dictionary:create:1',
        toolName: 'mcp__locode_dictionary__create',
        phase: 'succeeded',
      }),
    ).resolves.toEqual({ handled: true });
    expect(recordLocalActivity).toHaveBeenCalledWith({
      operationId: 'agent:dictionary:create:1',
      toolName: 'mcp__locode_dictionary__create',
      targets: [],
      phase: 'succeeded',
    });
  });
});
